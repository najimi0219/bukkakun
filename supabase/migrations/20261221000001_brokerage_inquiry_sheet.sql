CREATE TABLE public.brokerage_inquiry_sheet_snapshots (
  tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  imported_at TIMESTAMPTZ NOT NULL,
  readings JSONB NOT NULL CHECK (jsonb_typeof(readings) = 'object'),
  property_columns JSONB NOT NULL CHECK (jsonb_typeof(property_columns) = 'object')
);

ALTER TABLE public.brokerage_inquiry_sheet_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brokerage_inquiry_sheet_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.brokerage_inquiry_sheet_snapshots TO service_role;
