# Interface languages

The Settings → Language control stores the choice for this browser. The embedded Shop shares the parent origin’s cookie. A standalone Shop on a separate domain keeps its own preference. On the first visit the server reads the browser’s preferred languages. English (US) is the fallback.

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

## Editing messages

Each repository keeps its own source copy in `messages/en-US.json` and its five translations alongside it. Keep a sentence with its variables under a single key so translators can move the variables. ICU plural forms belong to the target language. Keep Pubky IDs, user names, authored posts, shop listings and addresses as supplied.

Run `npm test -- src/i18n` to check locale negotiation, key coverage and ICU arguments. Check changes to Settings on a fresh browser session and again after choosing another language and reloading. For the embedded Shop, change the preference while Shop is already open. Record language review feedback with the locale, message key, screen and proposed replacement.
