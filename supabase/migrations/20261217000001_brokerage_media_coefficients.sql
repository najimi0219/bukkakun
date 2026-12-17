ALTER TABLE public.brokerage_daily DROP CONSTRAINT brokerage_daily_metric_check;
ALTER TABLE public.brokerage_daily ADD CONSTRAINT brokerage_daily_metric_check
  CHECK (metric IN ('impressions','views','inquiries','favorites','viewings','offers','documentViews','adClicks'));
