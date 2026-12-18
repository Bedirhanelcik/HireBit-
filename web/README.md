# web: HireBit ana sitesi

Next.js + Supabase. Kurulum ve çalıştırma için kökteki [README](../README.md).

| Komut | İş |
|---|---|
| `npm run dev` | Geliştirme sunucusu |
| `npm test` | Birim testleri |
| `npm run test:db` | Şema ve RLS testleri; gerçek Supabase bağlantısı ister |
| `npm run db:push:dry` | Uygulanacak migration'ları listeler |
| `npm run db:push` | Migration'ları Supabase'e uygular |

Tarayıcı AI servisine doğrudan bağlanmaz; istekler Next.js sunucusundan geçer (`lib/ai/client.ts`).
