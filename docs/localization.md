# Interface languages

Signed-in users choose Settings → Language. Guests choose a language from the globe in the navigation and stay on the current page. Both entry points show the country flags alongside the native names, in a dropdown on desktop and a bottom sheet on mobile. The choice is stored for this browser. The embedded Shop shares the parent origin’s cookie. A standalone Shop on a separate domain keeps its own preference. On the first visit the server reads the browser’s preferred languages. If none of those languages is supported, the server uses the configured deployment locale and then English (US). The standalone offline page uses English (US) as its final fallback.

Dates and numbers use the selected interface locale. The Interests feed created during onboarding is an ordinary, editable feed. Its initial name uses the language selected at creation and stays with the feed across devices and later language changes.

## Shared vocabulary for review

The entries below are the current drafts used in the social app and Shop. “Make an offer” applies to a negotiated price and “Place bid” applies to an auction.

| English (US)  | Português (Brasil)    | Português (Portugal)  | Español             | Türkçe             | Bahasa Indonesia       |
| ------------- | --------------------- | --------------------- | ------------------- | ------------------ | ---------------------- |
| Settings      | Configurações         | Definições            | Configuración       | Ayarlar            | Pengaturan             |
| Home          | Início                | Início                | Inicio              | Ana sayfa          | Beranda                |
| Shop          | Loja                  | Loja                  | Tienda              | Mağaza             | Toko                   |
| Tagged        | Marcados              | Identificados         | Etiquetados         | Etiketlenenler     | Ditandai               |
| Tags          | Tags                  | Etiquetas             | Etiquetas           | Etiketler          | Tag                    |
| Posts         | Publicações           | Publicações           | Publicaciones       | Gönderiler         | Postingan              |
| Delete        | Excluir               | Eliminar              | Eliminar            | Sil                | Hapus                  |
| Save          | Salvar                | Guardar               | Guardar             | Kaydet             | Simpan                 |
| Copy link     | Copiar link           | Copiar ligação        | Copiar enlace       | Bağlantıyı kopyala | Salin tautan           |
| Messages      | Mensagens             | Mensagens             | Mensajes            | Mesajlar           | Pesan                  |
| Orders        | Pedidos               | Encomendas            | Pedidos             | Siparişler         | Pesanan                |
| Add to cart   | Adicionar ao carrinho | Adicionar ao carrinho | Añadir al carrito   | Sepete ekle        | Tambahkan ke keranjang |
| Checkout      | Finalizar compra      | Finalizar compra      | Finalizar la compra | Ödeme              | Pembayaran             |
| Make an offer | Fazer uma oferta      | Fazer uma proposta    | Hacer una oferta    | Teklif ver         | Ajukan penawaran       |
| Place bid     | Dar lance             | Licitar               | Pujar               | Teklif ver         | Ajukan tawaran         |
| Shipping      | Frete                 | Envio                 | Envío               | Kargo              | Pengiriman             |
| Inventory     | Estoque               | Inventário            | Inventario          | Envanter           | Inventaris             |

## Wording in context

The checkout progress indicator names the action or state that the buyer has reached. Step two is the order review. Payment confirmation appears only after all payments are confirmed. A refund address on the USDT screen is a wallet address. The seller's delivery address and a buyer's address label such as “Home” have separate meanings. Keep shop names, Pubky Ring, Bitkit, Synonym and user-supplied rate labels intact.

| Screen / meaning    | Português (Brasil)   | Português (Portugal)  | Español               | Türkçe           | Bahasa Indonesia         |
| ------------------- | -------------------- | --------------------- | --------------------- | ---------------- | ------------------------ |
| Order review step   | Revisão do pedido    | Revisão da encomenda  | Revisión del pedido   | Sipariş kontrolü | Tinjau pesanan           |
| Payment confirmed   | Pagamento confirmado | Pagamento confirmado  | Pago confirmado       | Ödeme onaylandı  | Pembayaran terkonfirmasi |
| Free shipping       | Frete grátis         | Portes grátis         | Envío gratis          | Ücretsiz kargo   | Gratis ongkir            |
| Local pickup        | Retirada no local    | Levantamento no local | Recogida en persona   | Elden teslim     | Ambil di tempat          |
| Recovery phrase     | Frase de recuperação | Frase de recuperação  | Frase de recuperación | Kurtarma ifadesi | Frasa pemulihan          |
| Marketplace listing | Anúncio              | Anúncio               | Anuncio               | İlan             | Iklan                    |

## Language references

Use published interface text for vocabulary, then read the English message and its component to establish who acts, what happened and what the user can do next. Use international Spanish with _tú_ in instructions. Brazilian and European Portuguese have separate wording for account access, files, orders, shipping and pickup. In Turkish, keep the verb and its subject or object in one message so the translation controls their order. Indonesian buttons use direct verbs such as _pilih_, _simpan_ and _kirim_.

- For Brazilian shipping, orders and refunds, compare the terms in Mercado Livre's buyer benefits and Mercado Pago's seller help. [Mercado Livre](https://www.mercadolivre.com.br/l/conheca-seus-beneficios) · [Mercado Pago](https://vendedores.mercadolivre.com.br/aprender/nota/como-fazer-estorno-de-dinheiro-com-o-mercado-pago)
- For Portugal, Worten provides delivery and collection terminology. Apple Portugal provides account and password wording. [Worten](https://www.worten.pt/worten-entregas/) · [Apple Portugal](https://support.apple.com/pt-pt/102656)
- For Spanish, compare purchase and refund wording in Mercado Libre México and auction bidding in eBay España. [Mercado Libre México](https://www.mercadolibre.com.mx/compra-protegida/) · [eBay España](https://www.ebay.es/help/selling/listings/vender-mediante-subastas?id=4110)
- For Turkish, compare the return flow with Trendyol and negotiated offers with sahibinden. [Trendyol](https://www.trendyol.com/s/trendyol-iade) · [sahibinden](https://yardim.sahibinden.com/hc/tr/articles/13572905739036-Al%C4%B1%C5%9Fveri%C5%9F-%C4%B0lanlar%C4%B1-Teklif-%C3%96zelli%C4%9Fi)
- For Indonesian, compare refund wording with Blibli and wallet recovery instructions with MetaMask. [Blibli](https://www.blibli.com/faq/topic/pengembalian-produk/pengembalian-dana/) · [MetaMask](https://support.metamask.io/id/configure/wallet/using-the-same-metamask-wallet-on-multiple-devices/)

Across all five locales, the review also used Mastodon's web catalogs for social interactions, WooCommerce 11.3.1 for commerce terminology and Bitcoin Core v32.1 for wallet vocabulary. For Pubky-specific features, check the signer, protocol or transaction state in the product. [Mastodon](https://github.com/mastodon/mastodon/tree/56258cf6d278de3e7f16dd27d279bf33a1a53d15/app/javascript/mastodon/locales) · [WooCommerce](https://translate.wordpress.org/projects/wp-plugins/woocommerce/stable/) · [Bitcoin Core](https://github.com/bitcoin/bitcoin/tree/v32.1/src/qt/locale)

## Translating a feature

1. Read the English message, its component and the action or state that displays it. Follow reused keys to their other callers. Trace labels supplied by option arrays, configuration objects, hooks and component props. Keep route names, filter values and persisted IDs stable, and translate the label where it is displayed. Include accessibility labels, validation, errors, notifications and empty states. Open the changed flow in a non-English locale on desktop and mobile, including any closed menu or drawer that contains the text. For example, the toast in `HumanLightningPayment.invoiceCopiedToClipboard` confirms that the invoice was copied. Payment can still be pending.
2. Search the English catalog for the same action, then read the corresponding translations and nearby copy in each locale. Reuse a key when its meaning and role match. Give a button and a status separate keys when they need different grammar. Check the shared vocabulary above. For an unfamiliar term, compare a published local interface in the same domain using the language references above. If a Pubky-specific concept has no equivalent, describe what the feature does in the register of that screen.
3. Add or update the source in `messages/en-US.json` and write each of `pt-BR`, `pt-PT`, `es`, `tr` and `id` from that meaning. For example, the editor’s Save button is _Salvar_ in Brazil and _Guardar_ in Portugal. Preserve who acts, what changes, amounts, conditions and timing. Keep brands, IDs, addresses and user-authored text intact. If the component and English disagree about a permission, payment or recovery step, flag the key and the discrepancy in the PR for the product owner.
4. Give each sentence one ICU message with named variables and rich-text tags for links or emphasis. Keep argument types, tag names, select values and any exact-count cases that change the meaning. Choose plural categories for the target language. Use the existing locale formatters for numbers, dates and amounts.
5. Run `npm test -- src/i18n` and the affected component tests. Read the changed messages as they appear in the flow in all five locales, using real-looking names, counts (0, 1 and 2) or amounts where relevant. Check long labels at mobile width and verify the accessible name of icon-only actions. Mention any new terminology decision, its source and any unverified flow in the PR so the next reviewer can reproduce the choice.

For changes to the language selector, also test a fresh session, a reload after choosing a language and switching languages while the embedded Shop is open. Record review feedback with the locale, message key, screen and proposed replacement.

## Form validation

Use `useLocalizedForm` for React Hook Form so that visible errors follow the selected language. Zod supplies its standard messages in the active locale. For a custom validation message, add its exact English wording to the `Validation` namespace and translate it in every catalog. Profile field limits use the `{count}` placeholder. Add an invalid input that exercises the rule in `src/i18n/validation-catalog.test.tsx` when you add or change a rule.
