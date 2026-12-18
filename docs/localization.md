# Interface languages

Signed-in users choose Settings → Language. Guests choose a language from the globe in the navigation and stay on the current page. Both entry points show the country flags alongside the native names, in a dropdown on desktop and a bottom sheet on mobile. The server saves a manual choice in a site-wide cookie. If saving fails, the current page and language stay in place. The embedded Shop shares the parent origin’s cookie. A standalone Shop on a separate domain keeps its own preference. On the first visit the server reads the browser’s preferred languages. If none of those languages is supported, the server uses the configured deployment locale and then English (US). The standalone offline page uses English (US) as its final fallback.

Brazilian Portuguese is held back: `messages/pt-BR.json` is kept complete and translated with every feature, but `pt-BR` is not in `LANGUAGES` (`src/i18n/locales.ts`), so no menu offers it, the server never selects it, a `pt` or `pt-BR` browser gets Português (Portugal), and a `pt-BR` cookie saved earlier is ignored in favour of the browser languages. Re-adding the entry to `LANGUAGES`, the flag in `LanguagePicker`, the `RouteError` catalog in `fallback-document.ts`, the copy in `public/offline.html`, and the `pt` base fallback in both resolvers releases it.

Use the selected interface locale when formatting dates and numbers for display. The Interests feed created during onboarding is an ordinary, editable feed. Its initial name uses the language selected at creation and stays with the feed across devices and later language changes.

## Shared vocabulary for review

These examples come from the social app and Shop. Compare the wording on the same screen in the [App catalogs](../messages) or the [Marketplace translation PR](https://github.com/pubky/pubky-marketplace/pull/595/files). In Shop, “Make offer” opens a price negotiation and “Place a bid” opens the auction dialog. “Checkout” below is the cart action. The order review step has its own wording in the next table.

| English (US)  | Português (Brasil)     | Português (Portugal)   | Español             | Türkçe                    | Bahasa Indonesia         |
| ------------- | ---------------------- | ---------------------- | ------------------- | ------------------------- | ------------------------ |
| Settings      | Configurações          | Definições             | Configuración       | Ayarlar                   | Pengaturan               |
| Home          | Início                 | Início                 | Inicio              | Ana sayfa                 | Beranda                  |
| Shop          | Loja                   | Loja                   | Tienda              | Mağaza                    | Toko                     |
| Tagged        | Marcados               | Identificados          | Etiquetados         | Etiketlenenler            | Ditandai                 |
| Tags          | Tags                   | Etiquetas              | Etiquetas           | Etiketler                 | Tag                      |
| Posts         | Publicações            | Publicações            | Publicaciones       | Gönderiler                | Postingan                |
| Delete        | Excluir                | Eliminar               | Eliminar            | Sil                       | Hapus                    |
| Save          | Salvar                 | Guardar                | Guardar             | Kaydet                    | Simpan                   |
| Copy link     | Copiar link            | Copiar ligação         | Copiar enlace       | Bağlantıyı kopyala        | Salin tautan             |
| Messages      | Mensagens              | Mensagens              | Mensajes            | Mesajlar                  | Pesan                    |
| Orders        | Pedidos                | Encomendas             | Pedidos             | Siparişler                | Pesanan                  |
| Added to cart | Adicionado ao carrinho | Adicionado ao carrinho | Añadido al carrito  | Sepete eklendi            | Ditambahkan ke keranjang |
| Checkout      | Finalizar compra       | Finalizar compra       | Finalizar la compra | Ödeme                     | Checkout                 |
| Make offer    | Fazer uma oferta       | Fazer uma proposta     | Hacer una oferta    | Teklif ver                | Ajukan penawaran         |
| Place a bid   | Dar um lance           | Licitar                | Pujar               | Açık artırmaya teklif ver | Ajukan tawaran lelang    |
| Shipping      | Frete                  | Envio                  | Envío               | Kargo                     | Pengiriman               |
| Inventory     | Estoque                | Stock                  | Inventario          | Stok                      | Inventaris               |

## Wording in context

Step two of checkout is the order review. For a checkout with multiple orders, the overall payment indicator shows confirmation once every payment is confirmed. Each order can show its own confirmation earlier.

In shipping settings, the seller enters the address they ship from. At checkout the buyer chooses a delivery address and can give it a label such as “Home”. For a USDT refund, the buyer confirms an Arbitrum One wallet address. The seller sends the funds and records the transaction. Use wording that distinguishes confirming the destination from recording the transfer. Preserve shop names, Pubky Ring, Bitkit, Synonym and user-supplied shipping rate labels.

| Screen / meaning    | Português (Brasil)   | Português (Portugal)  | Español               | Türkçe           | Bahasa Indonesia        |
| ------------------- | -------------------- | --------------------- | --------------------- | ---------------- | ----------------------- |
| Order review step   | Revisão do pedido    | Revisão da encomenda  | Revisión del pedido   | Sipariş kontrolü | Tinjau pesanan          |
| Payment confirmed   | Pagamento confirmado | Pagamento confirmado  | Pago confirmado       | Ödeme onaylandı  | Pembayaran dikonfirmasi |
| Free shipping       | Frete grátis         | Portes grátis         | Envío gratis          | Ücretsiz kargo   | Gratis ongkir           |
| Local pickup        | Retirada no local    | Levantamento no local | Recogida en persona   | Elden teslim     | Ambil di tempat         |
| Recovery phrase     | Frase de recuperação | Frase de recuperação  | Frase de recuperación | Kurtarma ifadesi | Frasa pemulihan         |
| Marketplace listing | Anúncio              | Anúncio               | Anuncio               | İlan             | Iklan                   |

## Language references

Use published interface text for vocabulary, then read the English message and its component to establish who acts, what happened and what the user can do next. Use international Spanish with _tú_ in instructions. Brazilian and European Portuguese have separate wording for account access, files, orders, shipping and pickup. In Turkish, keep the verb and its subject or object in one message so the translation controls their order. Indonesian buttons use direct verbs such as _pilih_, _simpan_ and _kirim_.

- For Brazilian shipping, orders and refunds, compare the terms in Mercado Livre's buyer benefits and Mercado Pago's seller help. [Mercado Livre](https://www.mercadolivre.com.br/l/conheca-seus-beneficios) · [Mercado Pago](https://vendedores.mercadolivre.com.br/aprender/nota/como-fazer-estorno-de-dinheiro-com-o-mercado-pago)
- For Portugal, Worten provides delivery and collection terminology. Apple Portugal provides account and password wording. [Worten](https://www.worten.pt/worten-entregas/) · [Apple Portugal](https://support.apple.com/pt-pt/102656)
- For Spanish, compare purchase and refund wording in Mercado Libre México and auction bidding in eBay España. [Mercado Libre México](https://www.mercadolibre.com.mx/compra-protegida/) · [eBay España](https://www.ebay.es/help/buying/bidding/bidding?id=4003)
- For Turkish, compare the return flow with Trendyol and negotiated offers with sahibinden. [Trendyol](https://www.trendyol.com/s/trendyol-iade) · [sahibinden](https://yardim.sahibinden.com/hc/tr/articles/13572905739036-Al%C4%B1%C5%9Fveri%C5%9F-%C4%B0lanlar%C4%B1-Teklif-%C3%96zelli%C4%9Fi)
- For Indonesian, compare refund wording with Blibli and wallet recovery instructions with MetaMask. [Blibli](https://www.blibli.com/faq/topic/pengembalian-produk/solusi-pengembalian/) · [MetaMask](https://support.metamask.com/id/configure/wallet/how-to-restore-your-metamask-wallet-from-secret-recovery-phrase/)

For social interactions, compare Mastodon's web catalogs. WooCommerce has localized commerce terms and Bitcoin Core has wallet vocabulary. For Pubky-specific features, check the signer, protocol or transaction state in the product. [Mastodon](https://github.com/mastodon/mastodon/tree/56258cf6d278de3e7f16dd27d279bf33a1a53d15/app/javascript/mastodon/locales) · [WooCommerce](https://translate.wordpress.org/projects/wp-plugins/woocommerce/stable/) · [Bitcoin Core](https://github.com/bitcoin/bitcoin/tree/v32.1/src/qt/locale)

## Translating a feature

1. Read the English message, its component and the action or state that displays it. Follow reused keys to their other callers. Trace labels supplied by option arrays, configuration objects, hooks and component props. Keep route names, filter values and persisted IDs stable, and translate the label where it is displayed. Include accessibility labels, validation, errors, notifications and empty states. Open the changed flow in a non-English locale on desktop and mobile, including any closed menu or drawer that contains the text. For example, the toast in `HumanLightningPayment.invoiceCopiedToClipboard` confirms that the invoice was copied. Payment can still be pending.
2. Search the English catalog for the same action, then read the corresponding translations and nearby copy in each locale. Reuse a key when its meaning and role match. Give a button and a status separate keys when they need different grammar. Check the shared vocabulary above. For an unfamiliar term, compare a published local interface in the same domain using the language references above. If a Pubky-specific concept has no equivalent, describe what the feature does in the register of that screen.
3. Add or update the source in `messages/en-US.json` and write each of `pt-BR`, `pt-PT`, `es`, `tr` and `id` from that meaning. For example, the editor’s Save button is _Salvar_ in Brazil and _Guardar_ in Portugal. Preserve who acts, what changes, amounts, conditions and timing. Keep brands, IDs, addresses and user-authored text intact. If the component and English disagree about a permission, payment or recovery step, flag the key and the discrepancy in the PR for the product owner.
4. Give each sentence one ICU message with named variables and rich-text tags for links or emphasis. Keep argument types, tag names, select values and any exact-count cases that change the meaning. Choose plural categories for the target language. Use the existing locale formatters for numbers, dates and amounts.
5. Run `npm test -- src/i18n` and the affected component tests. Read the changed messages as they appear in the flow in all five locales, using real-looking names, counts (0, 1 and 2) or amounts where relevant. Check long labels at mobile width and verify the accessible name of icon-only actions. Mention any new terminology decision, its source and any unverified flow in the PR so the next reviewer can reproduce the choice.

For language selector changes, test a first visit and reload after making a choice. With a second tab and the embedded Shop open, check that the new language appears on the current route. Go offline and try another language. The current language and any text being edited should remain on screen.

For wording feedback, include the locale, screen, message key, text shown and proposed replacement. For example, specify whether “Checkout” appears on the cart button or in the progress indicator. A screenshot helps when the surrounding text changes the meaning.

## Form validation

Use `useLocalizedForm` for React Hook Form. On a language change, revalidate visible schema errors. For an error from a post lookup, keep the result and translate its message key again. A valid URL can still point to a missing post. Zod supplies the standard validation messages. Both Portuguese variants use its Portuguese dictionary. The app supplies region-specific wording for custom messages. For a custom validation message, add its exact English wording to the `Validation` namespace and translate it in every catalog. Profile field limits use the `{count}` placeholder. Add an invalid input that exercises the rule in `src/i18n/validation-catalog.test.tsx` when you add or change a rule.

The standalone [offline page](../public/offline.html) embeds its copy so it can render without the app. When editing an `Offline` message, update the matching text in that page. The i18n tests render the page for all six locales.
