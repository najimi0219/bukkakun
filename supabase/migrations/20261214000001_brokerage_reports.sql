CREATE UNIQUE INDEX brokerage_property_tenant_key ON public.properties (tenant_id, id);

CREATE TABLE public.brokerage_settings (
  tenant_id UUID NOT NULL,
  property_id UUID PRIMARY KEY,
  last_report_on DATE,
  next_report_on DATE,
  reported_through DATE,
  FOREIGN KEY (tenant_id, property_id) REFERENCES public.properties (tenant_id, id) ON DELETE CASCADE,
  CHECK (last_report_on IS NULL OR next_report_on IS NULL OR last_report_on < next_report_on),
  CHECK (reported_through IS NULL OR (last_report_on IS NOT NULL AND reported_through <= last_report_on))
);

CREATE TABLE public.brokerage_shares (
  tenant_id UUID PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  digest TEXT UNIQUE NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE public.brokerage_listings (
  tenant_id UUID NOT NULL,
  property_id UUID NOT NULL,
  medium TEXT NOT NULL CHECK (medium IN ('reins','suumo','athome','homes','yahoo','rakumachi','kenbiya')),
  status TEXT NOT NULL CHECK (status IN ('unknown','listed','ended','unlisted')),
  reference TEXT NOT NULL,
  listing_url TEXT,
  metrics_url TEXT,
  checked_on DATE NOT NULL,
  PRIMARY KEY (property_id, medium),
  FOREIGN KEY (tenant_id, property_id) REFERENCES public.properties (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.brokerage_daily (
  tenant_id UUID NOT NULL,
  property_id UUID NOT NULL,
  medium TEXT NOT NULL CHECK (medium IN ('reins','suumo','athome','homes','yahoo','rakumachi','kenbiya')),
  reference TEXT NOT NULL CHECK (reference <> ''),
  day DATE NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('impressions','views','inquiries','favorites','viewings','offers')),
  value INT NOT NULL CHECK (value BETWEEN 0 AND 1000000000),
  source TEXT NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (property_id, medium, reference, day, metric),
  FOREIGN KEY (tenant_id, property_id) REFERENCES public.properties (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.brokerage_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  property_id UUID NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  base_report_on DATE,
  base_reported_through DATE,
  delivered_on DATE,
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (period_end - period_start BETWEEN 0 AND 365),
  CHECK (delivered_on IS NULL OR delivered_on >= period_end),
  FOREIGN KEY (tenant_id, property_id) REFERENCES public.properties (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX brokerage_settings_tenant_idx ON public.brokerage_settings (tenant_id);
CREATE INDEX brokerage_listings_tenant_idx ON public.brokerage_listings (tenant_id);
CREATE INDEX brokerage_reports_history_idx ON public.brokerage_reports (tenant_id, property_id, created_at DESC);

ALTER TABLE public.brokerage_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brokerage_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brokerage_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brokerage_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brokerage_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brokerage_settings, public.brokerage_shares, public.brokerage_listings,
  public.brokerage_daily, public.brokerage_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.brokerage_settings, public.brokerage_shares,
  public.brokerage_listings, public.brokerage_daily, public.brokerage_reports TO service_role;

CREATE FUNCTION public.brokerage_record_daily(
  target_tenant UUID, target_property UUID, target_medium TEXT, target_reference TEXT,
  source_name TEXT, observed TIMESTAMPTZ, readings JSONB
) RETURNS VOID LANGUAGE SQL SET search_path = '' AS $$
  INSERT INTO public.brokerage_daily
    (tenant_id, property_id, medium, reference, day, metric, value, source, observed_at)
  SELECT target_tenant, target_property, target_medium, target_reference, entry.day, entry.metric, entry.value, source_name, observed
    FROM jsonb_to_recordset(readings) AS entry(day DATE, metric TEXT, value INT)
  ON CONFLICT (property_id, medium, reference, day, metric) DO UPDATE
    SET value = EXCLUDED.value, source = EXCLUDED.source, observed_at = EXCLUDED.observed_at
    WHERE brokerage_daily.observed_at <= EXCLUDED.observed_at
$$;

CREATE FUNCTION public.brokerage_save_dates(
  target_tenant UUID, target_property UUID, actual DATE, next_date DATE
) RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE current_settings public.brokerage_settings;
BEGIN
  INSERT INTO public.brokerage_settings (tenant_id, property_id) VALUES (target_tenant, target_property)
    ON CONFLICT (property_id) DO NOTHING;
  SELECT * INTO STRICT current_settings FROM public.brokerage_settings
    WHERE tenant_id = target_tenant AND property_id = target_property FOR UPDATE;
  IF current_settings.reported_through IS NOT NULL AND actual IS DISTINCT FROM current_settings.last_report_on THEN
    RAISE EXCEPTION '確定済みの前回報告日は変更できません' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.brokerage_settings SET last_report_on = actual, next_report_on = next_date
    WHERE tenant_id = target_tenant AND property_id = target_property;
END
$$;

CREATE FUNCTION public.brokerage_deliver_report(
  target_tenant UUID, target_property UUID, target_report UUID, actual DATE, next_date DATE
) RETURNS DATE LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  current_settings public.brokerage_settings;
  draft public.brokerage_reports;
BEGIN
  INSERT INTO public.brokerage_settings (tenant_id, property_id) VALUES (target_tenant, target_property)
    ON CONFLICT (property_id) DO NOTHING;
  SELECT * INTO STRICT current_settings FROM public.brokerage_settings
    WHERE tenant_id = target_tenant AND property_id = target_property FOR UPDATE;
  SELECT * INTO STRICT draft FROM public.brokerage_reports
    WHERE id = target_report AND tenant_id = target_tenant AND property_id = target_property FOR UPDATE;
  IF draft.delivered_on IS NOT NULL THEN RETURN draft.delivered_on; END IF;
  IF draft.base_report_on IS DISTINCT FROM current_settings.last_report_on
     OR draft.base_reported_through IS DISTINCT FROM current_settings.reported_through THEN
    RAISE EXCEPTION '前回報告日が変わりました。新しい報告書を作成してください' USING ERRCODE = 'P0001';
  END IF;
  IF actual < draft.period_end OR (next_date IS NOT NULL AND next_date <= actual) THEN
    RAISE EXCEPTION '実施日と次回報告日を確認してください' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.brokerage_settings SET last_report_on = actual, next_report_on = next_date,
    reported_through = draft.period_end WHERE tenant_id = target_tenant AND property_id = target_property;
  UPDATE public.brokerage_reports SET delivered_on = actual,
    snapshot = jsonb_set(snapshot, '{nextReportOn}', coalesce(to_jsonb(next_date), 'null'::jsonb), true)
    WHERE id = target_report AND tenant_id = target_tenant AND property_id = target_property;
  RETURN actual;
END
$$;

REVOKE ALL ON FUNCTION public.brokerage_record_daily(UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, JSONB),
  public.brokerage_save_dates(UUID, UUID, DATE, DATE), public.brokerage_deliver_report(UUID, UUID, UUID, DATE, DATE)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brokerage_record_daily(UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, JSONB),
  public.brokerage_save_dates(UUID, UUID, DATE, DATE), public.brokerage_deliver_report(UUID, UUID, UUID, DATE, DATE)
  TO service_role;
