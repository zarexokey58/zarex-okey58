ZAREX OKEY 58 — Sürüm 2 — robot oyuncular

Render kurulumu:
1. Bu ZIP'i aç. GitHub'da yeni bir repository oluştur ve içindeki server.js, index.html, package.json dosyalarını kök dizine yükle.
2. Render > New Web Service > GitHub repository seç. Runtime Node; Build Command: npm install; Start Command: npm start. Ücretsiz plan mevcutsa onu seç.
3. Deploy sonrası Render'ın verdiği HTTPS adresini aç. Masa aç, kodu diğer oyunculara gönder. En az iki gerçek oyuncu katılınca Robotlarla başlat ile boş koltukları doldur; dört gerçek oyuncuyla normal başlat. Robotlar temel strateji kullanır. Ayrı bir tarayıcı/telefon üzerinden seyirci olarak aynı kodla izle.

Yerel test: Node.js 20+ ile npm start, sonra http://localhost:3000.

Sınırlar: normal Okey prototipi; 101, kalıcı hesaplar, moderasyon, gelişmiş puanlama, yeniden bağlanma ve TikTok entegrasyonu henüz yok. Masa verisi RAM'de kalır, sunucu yeniden başlarsa silinir. Masa şifresi yalnızca oyuncu katılımına uygulanır; seyirci kodla izleyebilir. Canlı yayından önce gerçek cihazlarda test gerekli. TikTok ekran paylaşımı hesabın özelliğine bağlıdır. Üretim ortamı için ek güvenlik ve yük testleri gerekli.
