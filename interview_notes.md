# Catatan Evaluasi Teknis & Presentasi Wawancara

Dokumen ini merangkum hasil akhir perbaikan pada layanan **Order & Automation Service** (`src/server.js`), bukti verifikasi pengujian, serta skrip narasi presentasi untuk sesi wawancara teknis.

---

## 1. Ringkasan Status Akhir

- **File yang dimodifikasi:** `src/server.js` saja (`git status --short`: `M src/server.js`)
- **File yang tidak disentuh:** `tests/server.test.js` dan `data/orders.json`
- **Hasil pengujian otomatis (`npm test`):** `7/7` lulus (`145.42 ms`)
- **Kesehatan layanan:** `GET /health` tetap mengembalikan `200 {"status":"ok"}` setelah menerima *payload* JSON rusak/non-objek (`{bad`, `[]`, `null`).

---

## 2. Matriks Perbandingan Before / After

| Persyaratan / Pemeriksaan | Sebelum (`Before`) | Sesudah (`After`) | Bukti Verifikasi |
| :--- | :--- | :--- | :--- |
| **1. Safe JSON Parsing (`POST /orders`)** | `JSON.parse(body)` tanpa `try/catch` memicu *crash* / *unhandled error* | `try/catch` + pengecekan *plain object* mengembalikan `400 {"error":"Invalid JSON"}` | `npm test` + *smoke check* (`{bad`, `[]`, `null`, lalu `GET /health` = `200`) |
| **2. Validasi Input (`customer`, `price`, `qty`)** | Tidak ada validasi; meloloskan spasi kosong, boolean, `<= 0`, `NaN`, `Infinity` | `parsePositiveNumber` + `validateOrderInput` melakukan *trim* `customer` dan menolak input invalid (`400`) | `npm test` (`POST /orders validates customer, price, and qty`) |
| **3. Koersi Angka & `SHIPPING_FEE`** | `shippingFee` *default* string `'15000'`, memicu *string concatenation* pada `total` | `parseShippingFee` + `Number()` memastikan `price`, `qty`, `shippingFee`, dan `total` bertipe `number` | `npm test` + *smoke check* (`50000 * 3 + 15000 === 165000`) |
| **4. Sanitasi `internalSecret`** | Respons `GET /orders` & `POST /orders` membocorkan `internalSecret` | `sanitizeOrder()` menghapus `internalSecret` di respons HTTP, sementara `writeOrders` tetap menyimpannya untuk audit | `npm test` + *smoke check* (`'internalSecret' in order === false`; persistensi tetap ada) |
| **5. Endpoint `GET /orders/summary`** | Route tidak tersedia (`404 Not Found`) | Mengembalikan `{ count, totalRevenue, averageOrderValue }` bertipe `number`, dengan *guard* `0` saat kosong | `npm test` + *smoke check* (data terisi & daftar kosong) |
| **Cakupan Perubahan (`git status`)** | Bersih | Hanya `M src/server.js` | Terverifikasi via `git status --short` |

---

## 3. Alur Verifikasi (`POST /orders` → `GET /orders/summary`)

```mermaid
sequenceDiagram
    participant C as Client
    participant S as src/server.js
    participant V as Guardrails (Parse/Validate/Price/Sanitize)
    participant D as data/orders.json

    C->>S: POST /orders { customer, price: "50000", qty: "3" }
    S->>V: JSON.parse(body) + plain object check
    alt Invalid JSON atau non-object
        V-->>S: error: Invalid JSON
        S-->>C: 400 { error: "Invalid JSON" }
    else Valid object
        S->>V: validateOrderInput(input)
        alt Invalid customer, price, atau qty
            V-->>S: error message
            S-->>C: 400 { error }
        else Valid & terkoersi
            V-->>S: { customer: "Rina Wijaya", price: 50000, qty: 3 }
            S->>D: readOrders()
            D-->>S: existing orders
            S->>S: total = price * qty + shippingFee (165000)
            S->>D: writeOrders() (menyimpan internalSecret untuk audit)
            S->>V: sanitizeOrder(newOrder)
            V-->>S: public order (tanpa internalSecret)
            S-->>C: 201 public order
        end
    end

    C->>S: GET /orders/summary
    S->>D: readOrders()
    D-->>S: all orders
    S->>S: count === 0 ? avg = 0 : totalRevenue / count
    S-->>C: 200 { count, totalRevenue, averageOrderValue }
```

---

## 4. Narasi Presentasi Wawancara (3 Poin Kunci)

### A. Dekomposisi Tugas & Pembatasan Scope ke `agy` (~45 detik)
> "Saya membagi pekerjaan ke dalam tiga fase terpisah supaya agen tidak langsung menebak-nebak atau melebar ke luar batas evaluasi.
>
> Pertama, **fase diagnosis *read-only***: saya minta `agy` memetakan arsitektur, alur data, dan lima titik rawan di `src/server.js` lengkap dengan diagram serta tabel risiko tanpa menyentuh file apa pun. Kedua, **fase implementasi terisolasi**: setelah *boundary* jelas, saya beri instruksi per *layer*—mulai dari *body parser*, validasi, koersi harga, sanitasi *egress*, sampai *endpoint* `GET /orders/summary`—dengan aturan ketat bahwa hanya `src/server.js` yang boleh diubah, dan `tests/server.test.js` dilarang disentuh. Ketiga, **fase verifikasi & pelaporan**: saya minta bukti *test suite*, *smoke check*, dan matriks *before/after*.
>
> Intinya, dekomposisi ini menjaga *context* tetap fokus, mempermudah *code review*, dan mencegah agen mengambil jalan pintas seperti mengubah *test*."

### B. Diff Kunci: `sanitizeOrder` & `parsePositiveNumber` (~45 detik)
> "Pada *diff* di `src/server.js`, dua *helper* yang paling krusial saya periksa adalah `sanitizeOrder` dan `parsePositiveNumber`.
>
> Untuk **`sanitizeOrder`**, saya memastikan penghapusan `internalSecret` hanya terjadi di *layer egress*—tepatnya saat merakit respons `GET /orders` dan `POST /orders`—sementara `writeOrders` tetap menyimpan `internalSecret` ke berkas audit. Jadi keamanan API terjaga tanpa merusak jejak audit internal.
>
> Untuk **`parsePositiveNumber`** dan validasi input, masalah utamanya di JavaScript adalah *type coercion* yang diam-diam: boolean seperti `true` bisa berubah jadi `1`, *string* kosong atau spasi bisa lolos, dan `SHIPPING_FEE` bertipe *string* sempat memicu *string concatenation* pada perhitungan `total`. Karena itu, validasi menolak boolean, `null`, `undefined`, *string* kosong/spasi, serta nilai non-finite atau `<= 0`, lalu mengonversi `price`, `qty`, dan `SHIPPING_FEE` secara eksplisit ke `number`."

### C. Verifikasi Terisolasi Memakai Temp Copy `orders.json` (~40 detik)
> "Untuk verifikasi akhir, saya tidak mengandalkan `npm test` saja. Pertama, saya pastikan `npm test` lulus penuh—`7/7` *passing*—dan `git status --short` hanya menampilkan `M src/server.js`.
>
> Kedua, saya menjalankan *smoke check* terhadap **salinan temporer `orders.json`** dengan konfigurasi `SHIPPING_FEE` dan *secret* uji. Dengan cara ini, saya bisa menguji *payload* rusak seperti `{bad`, `[]`, dan `null`, memastikan `GET /health` tetap `200`, memverifikasi `total` terhitung numerik, mengecek `internalSecret` hilang dari respons HTTP tapi tetap ada di *file* persistensi, serta menguji `GET /orders/summary` baik saat terisi maupun kosong—tanpa mengotori data asli proyek."

---

## 5. Checklist Cepat Sebelum Sesi Dimulai

- [ ] Pastikan `git status --short` tetap hanya menampilkan `M src/server.js` (simpan `INTERVIEW_NOTES.md` di luar repo jika tidak ingin masuk ke *commit*/penilaian).
- [ ] Siap menjelaskan perbedaan penanganan `SHIPPING_FEE = 0` vs `SHIPPING_FEE` kosong/invalid agar tidak tertimpa *default* karena pengecekan *falsy*.
- [ ] Buka `src/server.js` dan hasil terminal `npm test` sebagai rujukan visual saat menjelaskan *diff* kepada pewawancara.