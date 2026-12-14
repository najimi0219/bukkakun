-- Internal imports remain visible to the server-side brokerage workspace.
-- Restrictive policies keep them out of the legacy browser's permissive beta tables.
ALTER TABLE public.properties
  ADD COLUMN brokerage_private BOOLEAN NOT NULL DEFAULT false;

CREATE POLICY protect_brokerage_private_properties
  ON public.properties AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (NOT brokerage_private)
  WITH CHECK (NOT brokerage_private);

CREATE POLICY protect_brokerage_private_assignees
  ON public.property_assignees AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (EXISTS (SELECT 1 FROM public.properties p WHERE p.id = property_id AND NOT p.brokerage_private))
  WITH CHECK (EXISTS (SELECT 1 FROM public.properties p WHERE p.id = property_id AND NOT p.brokerage_private));

CREATE POLICY protect_brokerage_private_documents
  ON public.property_documents AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (EXISTS (SELECT 1 FROM public.properties p WHERE p.id = property_id AND NOT p.brokerage_private))
  WITH CHECK (EXISTS (SELECT 1 FROM public.properties p WHERE p.id = property_id AND NOT p.brokerage_private));
