// URL Web App Google Apps Script (GAS) APACA Consulting
const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbxhJ29sqa5M92O6Xfh1UOo1W7TfKh8BiM2BEnaGtgCPMG4OcBLX7C1rGCTrVtn4au6_/exec";


// Variabel Global untuk menyimpan data produk & promo
let globalSingleModulesMap = new Map();
let globalPromoList = [];
let appliedPromo = null;

document.addEventListener("DOMContentLoaded", () => {
    const lokasiInput = document.getElementById("lokasi");
    const submitBtn = document.getElementById("btnSubmit") || document.querySelector(".btn-submit");
    const btnApplyPromo = document.getElementById("btnApplyPromo");
    const btnClearPromo = document.getElementById("btnClearPromo");
    const kodePromoInput = document.getElementById("kodePromoInput");
    const fileInput = document.getElementById("buktiBayar");

    // 1. Deteksi Lokasi Otomatis via IP API
    fetch("https://ipapi.co/json/")
        .then(response => response.json())
        .then(data => {
            if (lokasiInput && data && data.city) {
                lokasiInput.value = `${data.city}, ${data.region || ""} (${data.country_name || ""})`.replace(/\s+\(\)/, "");
            }
        })
        .catch(() => {
            if (lokasiInput) {
                lokasiInput.value = "";
                lokasiInput.placeholder = "Ketik kota/lokasi Anda manual...";
            }
        });

    // 2. Fetch Katalog Produk (data.json)
    fetch("data.json")
        .then(response => {
            if (!response.ok) throw new Error("HTTP " + response.status);
            return response.json();
        })
        .then(data => {
            data.single_modules.forEach(m => globalSingleModulesMap.set(m.id, m));

            renderTabsAndModules(data.single_modules, "singleTabsContainer", "singleModulesContainer", false);
            renderTabsAndModules(data.bundling_modules, "bundlingTabsContainer", "bundlingModulesContainer", true);

            calculateTotal();
        })
        .catch(err => {
            console.error("Gagal memuat katalog data.json:", err);
            alert("Gagal memuat katalog produk. Pastikan file data.json tersedia.");
        });

    // 3. Fetch Daftar Kode Promo (kodepromo.json)
    fetch(`kodepromo.json?v=${Date.now()}`)
        .then(response => (response.ok ? response.json() : { promos: [] }))
        .then(data => {
            globalPromoList = Array.isArray(data.promos) ? data.promos : [];
        })
        .catch(err => {
            console.warn("kodepromo.json belum tersedia atau gagal dimuat:", err);
            globalPromoList = [];
        });

    // 4. Event Kode Promo
    if (btnApplyPromo) {
        btnApplyPromo.addEventListener("click", () => applyPromoCode());
    }
    if (kodePromoInput) {
        kodePromoInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                applyPromoCode();
            }
        });
    }
    if (btnClearPromo) {
        btnClearPromo.addEventListener("click", () => clearPromoCode());
    }

    // 5. Validasi Ukuran File Saat Dipilih
    if (fileInput) {
        fileInput.addEventListener("change", () => {
            const file = fileInput.files && fileInput.files[0];
            if (file && file.size > 5 * 1024 * 1024) {
                alert("Ukuran berkas terlalu besar! Maksimal ukuran berkas bukti bayar adalah 5 MB.");
                fileInput.value = "";
            }
        });
    }

    // 6. Tangani Submit Form
    document.getElementById("registrationForm").addEventListener("submit", async function (e) {
        e.preventDefault();

        const checkboxes = document.querySelectorAll('input[name="produk[]"]:checked');
        if (checkboxes.length === 0) {
            alert("Silakan pilih minimal 1 modul tes atau bundling.");
            return;
        }

        // Pastikan kalkulasi promo & total paling mutakhir
        calculateTotal();

        const totalBayar = parseInt(document.getElementById("totalValue").value, 10) || 0;
        const subtotalBayar = parseInt(document.getElementById("subtotalDisplay")?.dataset.raw || totalBayar, 10) || totalBayar;
        const potonganPromo = parseInt(document.getElementById("potonganPromoValue")?.value, 10) || 0;
        const kodePromo = document.getElementById("kodePromoValue")?.value || "";

        // Validasi Bukti Bayar khusus jika Total Bayar > 0
        if (totalBayar > 0 && (!fileInput.files || fileInput.files.length === 0)) {
            alert("Silakan upload bukti pembayaran terlebih dahulu.");
            return;
        }

        // Rekap semua kode_tes ke modul_diizinkan (Bebas duplikat)
        const modulDiizinkanSet = new Set();
        const produkDipilih = [];

        checkboxes.forEach(box => {
            produkDipilih.push(box.value);
            const listKode = (box.getAttribute("data-kode-tes") || "").split(",");
            listKode.forEach(k => {
                if (k.trim() !== "") modulDiizinkanSet.add(k.trim());
            });
        });

        const modulDiizinkanString = Array.from(modulDiizinkanSet).join(", ");

        // Pengolahan File Bukti Bayar ke Base64 (Hanya jika berbayar)
        let fileData = null;
        if (totalBayar > 0 && fileInput.files && fileInput.files.length > 0) {
            const file = fileInput.files[0];
            if (file.size > 5 * 1024 * 1024) {
                alert("Ukuran berkas terlalu besar! Maksimal ukuran berkas bukti bayar adalah 5 MB.");
                return;
            }
            try {
                fileData = await convertFileToBase64(file);
            } catch (error) {
                alert("Gagal memproses berkas bukti bayar.");
                return;
            }
        }

        const payload = {
            nama: document.getElementById("nama").value,
            email: document.getElementById("email").value,
            whatsapp: document.getElementById("whatsapp").value,
            jenis_kelamin: document.querySelector('input[name="jenisKelamin"]:checked')?.value || "",
            usia: document.getElementById("usia").value,
            instansi: document.getElementById("instansi").value,
            lokasi: document.getElementById("lokasi").value,
            tujuan_tes: document.getElementById("tujuanTes").value,
            produk_dipilih: produkDipilih.join(", "),
            modul_diizinkan: modulDiizinkanString,
            kode_promo: kodePromo,
            subtotal_bayar: subtotalBayar,
            potongan_promo: potonganPromo,
            total_bayar: totalBayar,
            bukti_bayar: fileData
        };

        submitBtn.disabled = true;
        submitBtn.innerText = "Memproses Pendaftaran...";

        fetch(GAS_WEB_APP_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify(payload)
        })
        .then(async res => {
            const text = await res.text();
            try {
                return JSON.parse(text);
            } catch {
                throw new Error("Respons server bukan JSON valid.");
            }
        })
        .then(response => {
            if (response.status === "success") {
                const receiptData = {
                    access_key: response.access_key,
                    nama: payload.nama,
                    email: payload.email,
                    whatsapp: payload.whatsapp,
                    instansi: payload.instansi,
                    lokasi: payload.lokasi,
                    modul_diizinkan: response.modul_diizinkan || payload.modul_diizinkan,
                    kode_promo: payload.kode_promo,
                    subtotal_bayar: payload.subtotal_bayar,
                    potongan_promo: payload.potongan_promo,
                    total_bayar: payload.total_bayar,
                    is_fallback: false
                };
                sessionStorage.setItem("pats_receipt_data", JSON.stringify(receiptData));
                window.location.href = "buktibayar.html";
            } else {
                alert("Terjadi kesalahan dari server: " + (response.message || "Gagal memproses."));
                submitBtn.disabled = false;
                submitBtn.innerText = "Daftar & Lanjut Pembayaran";
            }
        })
        .catch(err => {
            console.error("Gagal mengirim ke server GAS:", err);
            alert("Pengiriman ke server gagal atau terputus. Silakan periksa koneksi lalu coba lagi, atau hubungi admin APACA Consulting jika dana sudah terlanjur ditransfer.");
            submitBtn.disabled = false;
            submitBtn.innerText = "Daftar & Lanjut Pembayaran";
        });
    });
});

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatRupiah(amount) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0
    }).format(Number(amount) || 0);
}

// Helper Function: Konversi File ke Base64
function convertFileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({
            fileName: file.name,
            mimeType: file.type,
            base64: String(reader.result).split(",")[1]
        });
        reader.onerror = error => reject(error);
        reader.readAsDataURL(file);
    });
}

/* =======================================================================
   LOGIKA KODE PROMO
   ======================================================================= */
function applyPromoCode() {
    const inputEl = document.getElementById("kodePromoInput");
    const msgEl = document.getElementById("promoMessage");
    const rawCode = (inputEl?.value || "").trim().toUpperCase();

    if (!rawCode) {
        setPromoMessage("Masukkan kode promo terlebih dahulu.", "error");
        return;
    }

    const found = globalPromoList.find(p =>
        String(p.kode || "").trim().toUpperCase() === rawCode
    );

    if (!found) {
        appliedPromo = null;
        syncPromoHidden(null, 0);
        setPromoMessage("Kode promo tidak ditemukan di daftar aktif.", "error");
        calculateTotal();
        return;
    }

    if (found.aktif === false) {
        appliedPromo = null;
        syncPromoHidden(null, 0);
        setPromoMessage("Kode promo ini sudah tidak aktif.", "error");
        calculateTotal();
        return;
    }

    appliedPromo = found;
    inputEl.value = rawCode;
    calculateTotal();
}

function clearPromoCode() {
    appliedPromo = null;
    const inputEl = document.getElementById("kodePromoInput");
    if (inputEl) inputEl.value = "";
    syncPromoHidden(null, 0);
    setPromoMessage("", "");
    calculateTotal();
}

function computeDiscount(promo, subtotal) {
    if (!promo || subtotal <= 0) return { valid: false, discount: 0, reason: "Belum ada modul berbayar." };

    const minBelanja = Number(promo.minimal_belanja) || 0;
    if (subtotal < minBelanja) {
        return {
            valid: false,
            discount: 0,
            reason: `Minimal belanja untuk promo ini ${formatRupiah(minBelanja)}.`
        };
    }

    const tipe = String(promo.tipe || "nominal").toLowerCase();
    const nilai = Number(promo.nilai) || 0;
    let discount = 0;

    if (tipe === "persen") {
        discount = Math.round((subtotal * nilai) / 100);
        const maxPotongan = Number(promo.maks_potongan) || 0;
        if (maxPotongan > 0) {
            discount = Math.min(discount, maxPotongan);
        }
    } else {
        discount = nilai;
    }

    discount = Math.max(0, Math.min(discount, subtotal));
    return { valid: true, discount, reason: "" };
}

function syncPromoHidden(promo, discount) {
    const codeHidden = document.getElementById("kodePromoValue");
    const discHidden = document.getElementById("potonganPromoValue");
    const btnClear = document.getElementById("btnClearPromo");

    if (codeHidden) codeHidden.value = promo ? String(promo.kode).toUpperCase() : "";
    if (discHidden) discHidden.value = promo ? String(discount) : "0";
    if (btnClear) btnClear.style.display = promo ? "inline-block" : "none";
}

function setPromoMessage(text, type) {
    const msgEl = document.getElementById("promoMessage");
    if (!msgEl) return;
    msgEl.textContent = text;
    msgEl.className = "promo-message" + (type ? ` promo-${type}` : "");
}

/* =======================================================================
   FUNGSI UI/UX: RENDER TAB, HARGA CORET & ANTI-DUPLICATE
   ======================================================================= */
function renderTabsAndModules(items, tabsContainerId, listContainerId, isBundling) {
    const tabsContainer = document.getElementById(tabsContainerId);
    const listContainer = document.getElementById(listContainerId);
    if (!tabsContainer || !listContainer) return;

    const groupedData = items.reduce((acc, item) => {
        if (!acc[item.kategori]) acc[item.kategori] = [];
        acc[item.kategori].push(item);
        return acc;
    }, {});

    const categories = Object.keys(groupedData);
    if (categories.length === 0) return;

    categories.forEach((kategori, index) => {
        const safeKategoriId = kategori.replace(/[^a-zA-Z0-9]/g, "_") + "_" + (isBundling ? "bnd" : "sgl");

        const tabBtn = document.createElement("button");
        tabBtn.type = "button";
        tabBtn.className = `tab-btn ${index === 0 ? "active" : ""}`;
        tabBtn.innerText = kategori;
        tabBtn.onclick = () => activateTab(tabsContainer, listContainer, safeKategoriId, tabBtn);
        tabsContainer.appendChild(tabBtn);

        const tabPane = document.createElement("div");
        tabPane.className = `tab-pane ${index === 0 ? "active" : ""}`;
        tabPane.id = safeKategoriId;

        groupedData[kategori].forEach(item => {
            const label = document.createElement("label");
            label.className = "checkbox-item";

            let displayPrice = item.harga === 0
                ? `<span class="badge-free">GRATIS</span>`
                : `<span class="item-price">${formatRupiah(item.harga)}</span>`;

            let savingsInfo = "";
            if (isBundling && globalSingleModulesMap.size > 0 && item.harga > 0) {
                let realValue = 0;
                (item.kode_tes || []).forEach(kode => {
                    const single = globalSingleModulesMap.get(kode);
                    if (single) realValue += single.harga;
                });

                if (realValue > item.harga) {
                    const hemat = realValue - item.harga;
                    displayPrice = `
                        <div class="price-bundle-wrapper">
                            <span class="price-strike">${formatRupiah(realValue)}</span>
                            <span class="item-price">${formatRupiah(item.harga)}</span>
                        </div>
                    `;
                    savingsInfo = `<span class="badge-save">Hemat ${formatRupiah(hemat)}</span>`;
                }
            }

            const kodeTesString = Array.isArray(item.kode_tes) ? item.kode_tes.join(",") : item.id;
            const inputClass = isBundling ? "bundle-chk" : "single-chk";

            label.innerHTML = `
                <div class="item-left">
                    <input type="checkbox" name="produk[]" class="${inputClass}" value="${escapeHtml(item.id)}" data-nama="${escapeHtml(item.nama)}" data-harga="${Number(item.harga) || 0}" data-kode-tes="${escapeHtml(kodeTesString)}" onchange="calculateTotal()">
                    <div class="item-details">
                        <span class="item-name">${escapeHtml(item.nama)}</span>
                        ${savingsInfo}
                    </div>
                </div>
                <div class="item-right">${displayPrice}</div>
            `;
            tabPane.appendChild(label);
        });

        listContainer.appendChild(tabPane);
    });
}

function activateTab(tabsContainer, listContainer, targetPaneId, activeBtn) {
    tabsContainer.querySelectorAll(".tab-btn").forEach(btn => btn.classList.remove("active"));
    activeBtn.classList.add("active");

    listContainer.querySelectorAll(".tab-pane").forEach(pane => pane.classList.remove("active"));
    document.getElementById(targetPaneId).classList.add("active");
}

function calculateTotal() {
    // === CONFLICT GUARD (Anti Double-Pay) ===
    const bundleCheckboxes = document.querySelectorAll(".bundle-chk:checked");
    const includedCodesSet = new Set();

    bundleCheckboxes.forEach(box => {
        const codes = (box.getAttribute("data-kode-tes") || "").split(",");
        codes.forEach(c => includedCodesSet.add(c.trim()));
    });

    const singleCheckboxes = document.querySelectorAll(".single-chk");
    singleCheckboxes.forEach(box => {
        const id = box.value;
        const parentLabel = box.closest(".checkbox-item");

        if (includedCodesSet.has(id)) {
            box.checked = false;
            box.disabled = true;
            parentLabel.classList.add("disabled-by-bundle");
            parentLabel.setAttribute("title", "Modul ini sudah termasuk di dalam paket Bundling yang Anda pilih.");
        } else {
            box.disabled = false;
            parentLabel.classList.remove("disabled-by-bundle");
            parentLabel.removeAttribute("title");
        }
    });

    // === SUBTOTAL & SUMMARY ===
    const allCheckedBoxes = document.querySelectorAll('input[name="produk[]"]:checked');
    let subtotal = 0;
    let selectedNames = [];

    allCheckedBoxes.forEach(box => {
        subtotal += parseInt(box.getAttribute("data-harga"), 10) || 0;
        const namaLengkap = box.getAttribute("data-nama") || "";
        const kodeSingkat = namaLengkap.split(" - ")[0];
        selectedNames.push(kodeSingkat);
    });

    // === DISKON PROMO ===
    let discount = 0;
    let activePromoForPayload = null;

    if (appliedPromo) {
        const res = computeDiscount(appliedPromo, subtotal);
        if (res.valid) {
            discount = res.discount;
            activePromoForPayload = appliedPromo;
            const ket = appliedPromo.keterangan ? ` (${appliedPromo.keterangan})` : "";
            setPromoMessage(`Promo ${appliedPromo.kode} aktif: hemat ${formatRupiah(discount)}${ket}.`, "success");
        } else {
            discount = 0;
            setPromoMessage(res.reason, "error");
        }
    }

    const total = Math.max(0, subtotal - discount);
    syncPromoHidden(activePromoForPayload, discount);

    const subtotalRow = document.getElementById("subtotalRow");
    const subtotalDisplay = document.getElementById("subtotalDisplay");
    const diskonDisplay = document.getElementById("diskonDisplay");

    if (subtotalDisplay) {
        subtotalDisplay.textContent = formatRupiah(subtotal);
        subtotalDisplay.dataset.raw = String(subtotal);
    }
    if (diskonDisplay) {
        diskonDisplay.textContent = `-${formatRupiah(discount)}`;
    }
    if (subtotalRow) {
        subtotalRow.style.display = discount > 0 ? "block" : "none";
    }

    document.getElementById("totalDisplay").innerText = formatRupiah(total);
    document.getElementById("totalValue").value = total;

    const orderSummaryContainer = document.getElementById("orderSummaryContainer");
    if (orderSummaryContainer) {
        if (selectedNames.length === 0) {
            orderSummaryContainer.innerHTML = `<span class="text-muted">Belum ada modul yang dipilih</span>`;
        } else {
            orderSummaryContainer.innerHTML = `<strong>${selectedNames.length} Pilihan:</strong><br><span class="summary-list">${escapeHtml(selectedNames.join(", "))}</span>`;
        }
    }

    // Tampilkan / Sembunyikan Area Pembayaran & Info Rekening berdasarkan TOTAL AKHIR
    const buktiBayarGroup = document.getElementById("buktiBayarGroup");
    const infoRekeningGroup = document.getElementById("infoRekeningGroup");
    const buktiBayarInput = document.getElementById("buktiBayar");

    if (total === 0) {
        if (buktiBayarInput) {
            buktiBayarInput.removeAttribute("required");
            buktiBayarInput.value = "";
        }
        if (buktiBayarGroup) buktiBayarGroup.style.display = "none";
        if (infoRekeningGroup) infoRekeningGroup.style.display = "none";
    } else {
        if (buktiBayarInput) buktiBayarInput.setAttribute("required", "required");
        if (buktiBayarGroup) buktiBayarGroup.style.display = "block";
        if (infoRekeningGroup) infoRekeningGroup.style.display = "block";
    }
}
