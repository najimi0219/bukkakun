CREATE TABLE public.brokerage_faq (
  tenant_id UUID NOT NULL,
  property_id UUID PRIMARY KEY,
  items JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(items) = 'array'),
  revision INT NOT NULL DEFAULT 0,
  FOREIGN KEY (tenant_id, property_id) REFERENCES public.properties (tenant_id, id) ON DELETE CASCADE
);
ALTER TABLE public.brokerage_faq ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brokerage_faq FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.brokerage_faq TO service_role;

CREATE FUNCTION public.brokerage_save_faq(target_tenant UUID, target_property UUID, expected INT, entries JSONB)
RETURNS INT LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE updated_revision INT;
BEGIN
  INSERT INTO public.brokerage_faq (tenant_id, property_id) VALUES (target_tenant, target_property)
  ON CONFLICT (property_id) DO NOTHING;
  UPDATE public.brokerage_faq SET items = entries, revision = revision + 1
  WHERE tenant_id = target_tenant AND property_id = target_property AND revision = expected
  RETURNING revision INTO updated_revision;
  IF updated_revision IS NULL THEN
    RAISE EXCEPTION '別の画面でQ&Aが更新されました。最新の内容を開き直してください';
  END IF;
  RETURN updated_revision;
END
$$;

CREATE INDEX brokerage_reports_delivered_idx
  ON public.brokerage_reports (tenant_id, property_id, delivered_on DESC, period_end DESC, created_at DESC)
  WHERE delivered_on IS NOT NULL;

CREATE FUNCTION public.brokerage_recent_metric_reports(target_tenant UUID, target_property UUID)
RETURNS JSONB LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'deliveredOn', report.delivered_on, 'from', report.period_start, 'to', report.period_end,
      'series', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'medium', channel->>'medium', 'reference', channel->>'reference', 'summaries', channel->'summaries'
        ))
        FROM jsonb_array_elements(report.snapshot->'series') AS channel
        WHERE channel->>'medium' <> 'bukkenlink'
      ), '[]'::JSONB)
    ) ORDER BY report.delivered_on DESC, report.period_end DESC, report.created_at DESC, report.id DESC
  ), '[]'::JSONB)
  FROM (
    SELECT id, delivered_on, period_start, period_end, created_at, snapshot
    FROM public.brokerage_reports
    WHERE tenant_id = target_tenant AND property_id = target_property AND delivered_on IS NOT NULL
    ORDER BY delivered_on DESC, period_end DESC, created_at DESC, id DESC
    LIMIT 2
  ) AS report
$$;

REVOKE ALL ON FUNCTION public.brokerage_save_faq(UUID, UUID, INT, JSONB),
  public.brokerage_recent_metric_reports(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brokerage_save_faq(UUID, UUID, INT, JSONB),
  public.brokerage_recent_metric_reports(UUID, UUID) TO service_role;
