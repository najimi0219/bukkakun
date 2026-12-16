CREATE TABLE public.brokerage_viewing (
  tenant_id UUID NOT NULL,
  property_id UUID NOT NULL,
  details JSONB NOT NULL CHECK (jsonb_typeof(details) = 'object'),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (tenant_id, property_id),
  FOREIGN KEY (tenant_id, property_id) REFERENCES public.properties (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.brokerage_agent_notes (
  tenant_id UUID NOT NULL,
  property_id UUID NOT NULL,
  id UUID NOT NULL,
  inquiry_id UUID REFERENCES public.inquiries (id) ON DELETE CASCADE,
  manual JSONB,
  comment TEXT NOT NULL DEFAULT '' CHECK (char_length(comment) <= 4000),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (tenant_id, property_id, id),
  FOREIGN KEY (tenant_id, property_id) REFERENCES public.properties (tenant_id, id) ON DELETE CASCADE,
  CHECK (
    (inquiry_id IS NULL AND manual IS NOT NULL AND jsonb_typeof(manual) = 'object')
    OR (inquiry_id IS NOT NULL AND id = inquiry_id AND manual IS NULL)
  )
);
CREATE INDEX brokerage_agent_notes_inquiry_idx ON public.brokerage_agent_notes (inquiry_id) WHERE inquiry_id IS NOT NULL;

ALTER TABLE public.brokerage_viewing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brokerage_agent_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brokerage_viewing, public.brokerage_agent_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.brokerage_viewing, public.brokerage_agent_notes TO service_role;
