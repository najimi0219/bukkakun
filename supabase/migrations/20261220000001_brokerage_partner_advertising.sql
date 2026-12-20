CREATE TABLE public.brokerage_partner_advertising (
  tenant_id UUID NOT NULL,
  property_id UUID NOT NULL,
  permission TEXT NOT NULL CHECK (permission IN ('unknown', 'allowed', 'denied')),
  listings JSONB NOT NULL CHECK (jsonb_typeof(listings) = 'array' AND jsonb_array_length(listings) <= 50),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (tenant_id, property_id),
  FOREIGN KEY (tenant_id, property_id) REFERENCES public.properties (tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE public.brokerage_partner_advertising ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brokerage_partner_advertising FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.brokerage_partner_advertising TO service_role;
