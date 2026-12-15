ALTER TABLE public.brokerage_listings
  DROP CONSTRAINT brokerage_listings_medium_check,
  ADD CONSTRAINT brokerage_listings_medium_check CHECK (medium IN ('reins','suumo','athome','homes','yahoo','rakumachi','kenbiya','realestate','japanproperty','website')),
  ADD COLUMN edit_url TEXT, ADD COLUMN submitted_on DATE, ADD COLUMN edited_on DATE;
ALTER TABLE public.brokerage_daily
  DROP CONSTRAINT brokerage_daily_medium_check,
  ADD CONSTRAINT brokerage_daily_medium_check CHECK (medium IN ('reins','suumo','athome','homes','yahoo','rakumachi','kenbiya','realestate','japanproperty','website'));

ALTER TABLE public.brokerage_settings
  ADD COLUMN closed_stage TEXT CHECK (closed_stage IN ('contracted','settled')),
  ADD COLUMN mandate_kind TEXT,
  ADD COLUMN mandate_start DATE,
  ADD COLUMN mandate_end DATE,
  ADD COLUMN prices JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN tasks JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN competition JSONB NOT NULL DEFAULT '{"checked":"","items":[]}',
  ADD COLUMN revision INT NOT NULL DEFAULT 0;

INSERT INTO storage.buckets (id,name,public,file_size_limit)
VALUES ('brokerage-private','brokerage-private',false,52428800);

CREATE TABLE public.brokerage_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL, property_id UUID NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('flyer','agent','contract','competitor')),
  name TEXT NOT NULL, link TEXT, extension TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((link IS NULL) <> (extension IS NULL)),
  FOREIGN KEY (tenant_id,property_id) REFERENCES public.properties (tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX brokerage_files_lookup ON public.brokerage_files(tenant_id,property_id,created_at DESC);
ALTER TABLE public.brokerage_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brokerage_files FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,DELETE ON public.brokerage_files TO service_role;

-- Serialize edits per property. The old form still understands "closed". Never change publication.
CREATE FUNCTION public.brokerage_update_workspace(target_tenant UUID,target_property UUID,expected INT,patch JSONB)
RETURNS VOID LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s public.brokerage_settings; p public.properties; stage TEXT; amount BIGINT;
BEGIN
  SELECT * INTO STRICT p FROM public.properties WHERE tenant_id=target_tenant AND id=target_property FOR UPDATE;
  INSERT INTO public.brokerage_settings (tenant_id,property_id) VALUES(target_tenant,target_property)
    ON CONFLICT (property_id) DO NOTHING;
  SELECT * INTO STRICT s FROM public.brokerage_settings WHERE tenant_id=target_tenant AND property_id=target_property FOR UPDATE;
  IF s.revision IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'ほかの更新があります。再読み込みしてください';
  END IF;
  IF patch ? 'price' THEN
    amount := (patch->>'price')::bigint;
    IF p.price IS DISTINCT FROM (patch->>'before')::bigint THEN RAISE EXCEPTION '価格が変更されています。再読み込みしてください'; END IF;
    IF amount <> p.price THEN
      s.prices := jsonb_build_array(jsonb_build_object('at',now(),'before',p.price,'after',amount)) || s.prices;
      UPDATE public.properties SET price=amount WHERE tenant_id=target_tenant AND id=target_property;
    END IF;
  END IF;
  IF patch ? 'stage' THEN
    stage := patch->>'stage';
    IF p.availability_status IS DISTINCT FROM patch->>'before' THEN RAISE EXCEPTION '状況が変更されています。再読み込みしてください'; END IF;
    s.closed_stage := CASE WHEN stage IN ('contracted','settled') THEN stage END;
    UPDATE public.properties SET availability_status=CASE WHEN s.closed_stage IS NULL THEN stage ELSE 'closed' END,
      availability_updated_at=now() WHERE tenant_id=target_tenant AND id=target_property;
  END IF;
  IF patch ? 'mandate_kind' THEN
    s.mandate_kind:=patch->>'mandate_kind';
    s.mandate_start:=(patch->>'mandate_start')::date;
    s.mandate_end:=(patch->>'mandate_end')::date;
  END IF;
  UPDATE public.brokerage_settings SET revision=revision+1,prices=s.prices,closed_stage=s.closed_stage,
    mandate_kind=s.mandate_kind,mandate_start=s.mandate_start,mandate_end=s.mandate_end,
    tasks=coalesce(patch->'tasks',s.tasks),competition=coalesce(patch->'competition',s.competition)
  WHERE tenant_id=target_tenant AND property_id=target_property;
END
$$;
REVOKE ALL ON FUNCTION public.brokerage_update_workspace(UUID,UUID,INT,JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brokerage_update_workspace(UUID,UUID,INT,JSONB) TO service_role;
ALTER TABLE public.brokerage_reports ADD COLUMN revision INT NOT NULL DEFAULT 0;
