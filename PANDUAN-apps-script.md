# Panduan Pasang KataKilas (Google Apps Script)

Seluruh toko berjalan gratis di akun Google-mu. Tidak perlu GitHub, Vercel, atau Netlify.

- **Apps Script** menampilkan toko dan dashboard. Alamat tokomu adalah URL aplikasi web yang berakhiran `/exec`.
- **Google Sheets** menjadi database: judul, series, pesanan, unduhan, voucher, klaim, komentar, request, dan pengaturan.
- **Google Drive** menyimpan file ebook di folder **KataKilas Ebook** (privat), serta cover, preview, dan QRIS di folder **KataKilas Gambar**.
- **Gmail** mengirim file ke pembeli dan notifikasi ke kamu.

Proyek Apps Script-nya berisi dua file: **Code.gs** (server) dan **Index** (tampilan toko).

## Alur pembelian

1. Pembeli memilih judul dan format, memasang voucher kalau ada, mengisi email, lalu klik **Lanjut bayar**. Pesanan tercatat dengan status **Belum bayar**.
2. Pembeli melihat total bayar dan gambar QRIS, lalu membayar sesuai total.
3. Pembeli klik **Saya sudah bayar**. Status berubah jadi **Sudah bayar, cek dulu**, dan kamu dapat email notifikasi berisi email pembeli, judul, dan total.
4. Kamu cek mutasi QRIS, lalu di **Dashboard → Pesanan** ubah status jadi **Lunas**.
5. Pembeli otomatis dapat email berisi file terlampir (kalau total di bawah ±18 MB) plus tombol **Buka halaman unduhan**.
6. Pesanan yang tidak dibayar selama 2 hari otomatis jadi **Batal**.

> **Tanpa kode unik:** total bayar sama persis dengan harga. Untuk mencocokkan pembayaran, pakai waktu masuk dan nominal di mutasi QRIS, dibandingkan dengan email notifikasi atau daftar **Sudah bayar, cek dulu**. Kalau ada dua pesanan dengan nominal sama di waktu yang berdekatan, tanyakan nama pengirim lewat email pembeli, lalu tulis di **Catatan internal** pesanan.

---

## 1. Siapkan spreadsheet dan kode

1. Buka [sheets.new](https://sheets.new) pakai **Gmail pribadi**, lalu beri nama spreadsheet-nya, misalnya **KataKilas Database**. Kalau sudah punya spreadsheet KataKilas sebelumnya, pakai saja yang itu. Data lama tetap aman.
2. Klik **Ekstensi → Apps Script**.
3. Hapus isi `Code.gs`, tempel seluruh isi file **Code.gs**, lalu simpan.
4. Klik **+ → HTML**, beri nama **Index** (huruf I besar, tanpa .html), lalu tempel seluruh isi file **Index.html**. Kalau file Index sudah ada, ganti isinya.
5. Klik ikon simpan 💾.

## 2. Jalankan setup (sekali saja)

1. Di toolbar editor, pilih fungsi **setup**, lalu klik **Jalankan**.
2. Google akan minta izin. Klik **Tinjau izin → pilih akunmu → Lanjutan → Buka proyek (tidak aman) → Izinkan**. Peringatan ini wajar karena skripnya buatanmu sendiri.
3. Setup membuat sheet-sheet database dan dua folder di Drive.

> Sudah pernah memasang versi lama? Tetap jalankan **setup** sekali lagi, karena versi ini butuh izin tambahan untuk mengunggah file besar ke Drive.

## 3. Terbitkan sebagai aplikasi web

1. Klik **Terapkan → Deployment baru → ⚙️ → Aplikasi web**.
2. Isi **Jalankan sebagai: Saya** dan **Siapa yang memiliki akses: Siapa saja**.
3. Klik **Terapkan**, lalu salin **URL aplikasi web** (berakhiran `/exec`). Inilah alamat tokomu, dan ini yang kamu bagikan ke pembeli.

> **Setiap kali mengubah kode:** Terapkan → Kelola deployment → ✏️ Edit → Versi: **Versi baru** → Terapkan. URL-nya tetap sama.

## 4. Masuk ke dashboard penjual

1. Buka halaman masuk dengan salah satu cara ini:
   - Ketuk **logo KataKilas di bagian paling bawah toko 5 kali** dengan cepat.
   - Buka `URL-tokomu?p=dapur-katakilas` (bisa disimpan sebagai bookmark).
2. Isi login awal:
   - **Kode akses:** `katakilas`
   - **Username:** `owner`
   - **Password:** `katakilas123`
3. Langsung ganti ketiganya di **Pengaturan**: kode akses, password, dan alamat rahasia.

> Server hanya menerima login kalau kode akses, username, dan password ketiganya benar. Setelah 8 kali salah, login dikunci 5 menit.

## 5. Atur toko pertama kali (Dashboard → Pengaturan)

1. **Pindahkan data lama** (kalau ada): di versi lama klik **Unduh cadangan (.json)**, lalu di sini klik **Pulihkan dari file**.
2. **Database & email:** isi email notifikasi, lalu klik **Kirim email tes**.
3. **Pembayaran:** unggah gambar QRIS, dan isi nomor WhatsApp kalau mau menerima konfirmasi lewat WA.
4. **Unduhan & pengiriman file:** atur batas unduhan per file (bawaan 5 kali) dan masa berlaku link (bawaan 30 hari).
5. **FAQ:** sesuaikan pertanyaan yang tampil di beranda.

## 6. Menambah judul

1. Buka **Judul → + Tambah judul**. Isi judul, kategori, harga, dan deskripsi.
2. Di **Format & file ebook**, klik **Unggah file** untuk tiap format, atau **Unggah beberapa file sekaligus**. File tersimpan privat di Drive. Bisa sampai 300 MB per file, dan halaman harus tetap terbuka sampai unggahan selesai.
3. Unggah cover, foto info (opsional), dan preview sampai 20 halaman.
4. Klik **Tambah judul**.

Untuk **Series**, isi kategori Series, nama series, dan **Buku ke-** (nomor urut aslinya di series). Tiap buku tetap tampil satuan di katalog.

- Kamu boleh menerjemahkan tidak berurutan, misalnya buku 2, lalu 4, baru 1. Toko tetap menampilkannya urut 1, 2, 4, dan nomor yang belum ada ditandai "segera hadir".
- Nomor buku bisa diubah juga di menu **Series**, lewat kotak **Buku** di samping tiap judul. Cover dan deskripsi series diatur di menu yang sama.

**Nuansa warna latar:** bingkai cover otomatis, cover teks otomatis, dan kartu info buku mengikuti genre:

| Nuansa | Genre |
|---|---|
| Gelap | dark romance, mafia, thriller, horor, misteri, psychological, romantic suspense |
| Terang (hampir putih) | sport romance, komedi romantis, slice of life, cerita ceria |
| Sedang | contemporary, romance, fantasi, dan genre lainnya |

Kalau mau memilih sendiri, pakai **Nuansa warna latar** di form judul. Isi genre atau nuansa **sebelum** mengunggah cover. Kalau genrenya diganti setelah cover diunggah (masih di form yang sama), bingkainya otomatis digambar ulang. Cover yang sudah tersimpan sebelumnya perlu diunggah ulang supaya nuansanya ikut berubah.

**Terjemahan ulang:** centang **Tandai sebagai terjemahan ulang**, lalu unggah file versi baru. Pembeli lama bisa mengambilnya gratis lewat halaman **Klaim** di toko.

## Alamat halaman toko

Semua halaman memakai URL `/exec` ditambah `?p=`:

| Halaman | Alamat |
|---|---|
| Beranda | `URL-tokomu` |
| Katalog | `URL-tokomu?p=katalog` |
| Detail buku | `URL-tokomu?p=buku/15` (tombol **Bagikan** membuatnya otomatis) |
| Cek pesanan | `URL-tokomu?p=cek` |
| Klaim | `URL-tokomu?p=klaim` |
| Unduhan | `URL-tokomu?p=unduh/<kode>` (dikirim otomatis lewat email) |

## Kalau ada masalah

| Yang muncul | Penyebab & solusi |
|---|---|
| `Script function not found: doGet` | Code.gs belum tersimpan, atau isinya belum ditempel semua. Tempel ulang, simpan, lalu buat Versi baru. |
| `Tidak ditemukan file HTML bernama Index` | Nama file HTML harus persis **Index**, dengan huruf I besar dan tanpa .html. |
| Perubahan kode tidak muncul | Buat **Versi baru** di Kelola deployment. |
| Toko menampilkan data contoh | Kamu membuka file Index.html langsung. Buka lewat URL `/exec`. |
| "Gagal memulai unggahan" | Jalankan **setup** sekali lagi supaya izin unggah file diberikan, lalu buat Versi baru. |
| Login selalu salah, atau lupa kode akses / password / alamat rahasia | Di editor Apps Script, jalankan **resetAksesPenjual**. Akses kembali ke bawaan. |
| Pembeli melihat tulisan "Aplikasi ini dibuat oleh pengguna Google Apps Script" | Ini normal untuk semua aplikasi Apps Script dan tidak bisa dihilangkan. |

## Batasan yang perlu kamu tahu

- **Kuota Gmail biasa: 100 email per hari**, kira-kira cukup untuk 50 pesanan (notifikasi + file). Sisa kuota terlihat di Pengaturan.
- **Lampiran email maksimal ±18 MB per pesanan.** Lebih dari itu, pembeli mengunduh lewat halaman unduhan.
- **Unggah dan unduh file besar berjalan bertahap** per 4 MB, jadi tunggu sampai 100%.
- **Pengecekan bayar masih manual** lewat mutasi QRIS.

## Struktur sheet

| Sheet | Isi |
|---|---|
| Produk | judul, kategori, series, harga, format & file (id file Drive), cover, preview |
| Series | nama, deskripsi, cover |
| Pesanan | nomor, email, item, subtotal, diskon, voucher, total, status, catatan, kode unduhan |
| Unduhan | kode unduhan per pesanan, jumlah unduhan per file, masa berlaku |
| Voucher | kode, jenis, nilai, minimal, kuota, berlaku sampai, aktif |
| Klaim | riwayat klaim terjemahan ulang |
| Komentar, Request | sesuai namanya |
| Pengaturan | key / value (termasuk `secret` = alamat rahasia dashboard) |

Status pesanan: `BARU` (belum bayar), `MENUNGGU` (pembeli bilang sudah bayar), `LUNAS`, `BATAL`, `REFUND`.
