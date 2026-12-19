-- 社内共有リンク。会社用閲覧リンク (brokerage_shares) と分けて管理し、失効させるまで有効。
-- リンク本体は保存せず、SHA-256 の digest だけを持つ。
CREATE TABLE public.brokerage_staff_shares (
  tenant_id UUID PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  digest TEXT UNIQUE NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.brokerage_staff_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brokerage_staff_shares FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.brokerage_staff_shares TO service_role;
