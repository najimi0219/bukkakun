ALTER TABLE public.brokerage_listings
  ADD COLUMN admin_url TEXT,
  ADD COLUMN note TEXT CHECK (char_length(note) <= 500);

ALTER TABLE public.brokerage_listings
  DROP CONSTRAINT brokerage_listings_status_check,
  ADD CONSTRAINT brokerage_listings_status_check
    CHECK (status IN ('unknown', 'listed', 'configured', 'draft', 'ended', 'unlisted'));
