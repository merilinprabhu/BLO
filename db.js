// ══════════════════════════════════════════════════════════════════════════
//  BLO SMART PORTAL V5.0 - UNIFIED DATA STORE & INDEXEDDB MANAGER (db.js)
// ══════════════════════════════════════════════════════════════════════════

let currentBloName = "ರಾಮಚಂದ್ರ ಕೆ.";
let currentPartNo = "87";

// ─── INDEXEDDB FOR UNLIMITED PHOTOS, NOTES & VOTERS DATA STORAGE ─────────
const photoCache = {};
const windowVoterMemoryCache = {};

const photoDB = {
  dbName: "BLO_Voter_App_DB_V5",
  dbVersion: 2,
  db: null,
  async init() {
    if (this.db) return this.db;
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(this.dbName, this.dbVersion);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos");
          if (!db.objectStoreNames.contains("notes")) db.createObjectStore("notes");
          if (!db.objectStoreNames.contains("voters")) db.createObjectStore("voters");
        };
        req.onsuccess = (e) => {
          this.db = e.target.result;
          resolve(this.db);
        };
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  },
  async savePhoto(photoKey, dataUrl) {
    photoCache[photoKey] = dataUrl;
    await this.init();
    if (!this.db) return false;
    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction("photos", "readwrite");
        tx.objectStore("photos").put(dataUrl, photoKey);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  },
  async getPhoto(photoKey) {
    if (photoCache[photoKey]) return photoCache[photoKey];
    await this.init();
    if (!this.db) return null;
    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction("photos", "readonly");
        const req = tx.objectStore("photos").get(photoKey);
        req.onsuccess = () => {
          if (req.result) photoCache[photoKey] = req.result;
          resolve(req.result || null);
        };
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  },
  async saveVotersToIDB(partNo, votersList) {
    await this.init();
    if (!this.db) return false;
    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction("voters", "readwrite");
        tx.objectStore("voters").put(votersList, `voters_${partNo}`);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  },
  async getVotersFromIDB(partNo) {
    await this.init();
    if (!this.db) return null;
    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction("voters", "readonly");
        const req = tx.objectStore("voters").get(`voters_${partNo}`);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }
};

// ─── SESSION MANAGEMENT ────────────────────────────────────────────────
function loadSessionData() {
  const session = sessionStorage.getItem("blo_session_v5");
  if (session) {
    try {
      const data = JSON.parse(session);
      currentBloName = data.bloName || "ರಾಮಚಂದ್ರ ಕೆ.";
      currentPartNo = data.partNo || "87";
    } catch (e) {}
  }
  updateHeaderDisplays();
}

function updateHeaderDisplays() {
  const bloDisp = document.getElementById("headerBloName");
  if (bloDisp) bloDisp.textContent = currentBloName;

  const partSelect = document.getElementById("headerPartSelect");
  if (partSelect) partSelect.value = currentPartNo;

  const badge = document.getElementById("headerPartBadge");
  if (badge) badge.textContent = `ಭಾಗ ${currentPartNo}`;
}

function switchPartNumber(partNo) {
  currentPartNo = partNo;
  sessionStorage.setItem("blo_session_v5", JSON.stringify({ bloName: currentBloName, partNo: partNo }));
  updateHeaderDisplays();
  if (typeof loadPageData === 'function') {
    loadPageData(partNo);
  }
  showToast(`ಬೂತ್ ಭಾಗ ${partNo} ಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.`, "info");
}

function handleLogout() {
  sessionStorage.removeItem("blo_session_v5");
  window.location.href = "index.html";
}

// ─── UNIFIED MULTI-TIER VOTERS DATA ACCESSORS ───────────────────────────────
async function getVotersForPart(partNo) {
  // Tier 1: In-Memory Cache
  if (windowVoterMemoryCache[partNo] && windowVoterMemoryCache[partNo].length > 0) {
    return windowVoterMemoryCache[partNo];
  }

  // Tier 2: Primary LocalStorage Key
  const primaryKey = `voters_v5_part_${partNo}`;
  const saved = localStorage.getItem(primaryKey);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        windowVoterMemoryCache[partNo] = parsed;
        return parsed;
      }
    } catch (e) {}
  }

  // Tier 3: Alternative LocalStorage Keys
  const altKeys = [`voters_part_${partNo}`, `blo_voters_part_${partNo}`, `voters`, `current_voters` ];
  for (let k of altKeys) {
    const altSaved = localStorage.getItem(k);
    if (altSaved) {
      try {
        const parsedAlt = JSON.parse(altSaved);
        if (Array.isArray(parsedAlt) && parsedAlt.length > 0) {
          windowVoterMemoryCache[partNo] = parsedAlt;
          try { localStorage.setItem(primaryKey, JSON.stringify(parsedAlt)); } catch (e) {}
          return parsedAlt;
        }
      } catch (e) {}
    }
  }

  // Tier 4: IndexedDB Unlimited Storage
  try {
    const idbVoters = await photoDB.getVotersFromIDB(partNo);
    if (idbVoters && Array.isArray(idbVoters) && idbVoters.length > 0) {
      windowVoterMemoryCache[partNo] = idbVoters;
      try { localStorage.setItem(primaryKey, JSON.stringify(idbVoters)); } catch (e) {}
      return idbVoters;
    }
  } catch (e) {}

  // Tier 5: SessionStorage Backup
  const sess = sessionStorage.getItem(`voters_temp_${partNo}`);
  if (sess) {
    try {
      const parsedSess = JSON.parse(sess);
      if (Array.isArray(parsedSess) && parsedSess.length > 0) {
        windowVoterMemoryCache[partNo] = parsedSess;
        return parsedSess;
      }
    } catch (e) {}
  }

  // Tier 6: Fetch from Firebase Cloud Realtime Database!
  if (typeof fetchVotersFromFirebase === 'function') {
    try {
      const cloudVoters = await fetchVotersFromFirebase(partNo);
      if (cloudVoters && cloudVoters.length > 0) {
        windowVoterMemoryCache[partNo] = cloudVoters;
        try { localStorage.setItem(primaryKey, JSON.stringify(cloudVoters)); } catch (e) {}
        photoDB.saveVotersToIDB(partNo, cloudVoters);
        return cloudVoters;
      }
    } catch (err) {
      console.warn("Cloud fallback fetch failed:", err);
    }
  }

  return [];
}

async function saveVotersForPart(partNo, data) {
  const primaryKey = `voters_v5_part_${partNo}`;

  // Update Memory Cache
  windowVoterMemoryCache[partNo] = data;

  // Process photos to IndexedDB
  const lightData = data.map(v => {
    const vCopy = { ...v };
    if (vCopy.photoUrl && vCopy.photoUrl.startsWith("data:image")) {
      const photoKey = `photo_${partNo}_${vCopy.slNo}`;
      photoDB.savePhoto(photoKey, vCopy.photoUrl);
      vCopy.photoUrl = `idb:${photoKey}`;
    }
    return vCopy;
  });

  // Save to IndexedDB (Unlimited Size)
  photoDB.saveVotersToIDB(partNo, lightData);

  // Save to SessionStorage Backup
  try {
    sessionStorage.setItem(`voters_temp_${partNo}`, JSON.stringify(lightData));
  } catch (e) {}

  // Save to LocalStorage Primary & Secondary
  try {
    localStorage.setItem(primaryKey, JSON.stringify(lightData));
    localStorage.setItem(`voters_part_${partNo}`, JSON.stringify(lightData));
  } catch (e) {
    // If LocalStorage Quota Exceeded, save lightweight summary
    const superLight = lightData.map(v => ({
      id: v.id, slNo: v.slNo, epicNo: v.epicNo, nameKn: v.nameKn, relNameKn: v.relNameKn, relType: v.relType, houseNo: v.houseNo, age: v.age, gender: v.gender, status: v.status, isMapDone: v.isMapDone, isProgenyDone: v.isProgenyDone, ref2002Epic: v.ref2002Epic
    }));
    try {
      localStorage.setItem(primaryKey, JSON.stringify(superLight));
    } catch (err) {}
  }

  // Trigger Firebase Cloud Sync asynchronously
  if (typeof syncVotersToFirebase === 'function') {
    syncVotersToFirebase(partNo, lightData);
  }
}

// ─── 2002 REFERENCE ELECTORAL ROLL ACCESSORS ─────────────────────────────
async function get2002RollForPart(partNo) {
  const key = `blo_2002_roll_part_${partNo}`;
  const saved = localStorage.getItem(key);
  if (saved) {
    try { return JSON.parse(saved); } catch(e){}
  }
  if (typeof fetch2002RollFromFirebase === 'function') {
    const cloudRoll = await fetch2002RollFromFirebase(partNo);
    if (cloudRoll) return cloudRoll;
  }
  return [];
}

async function save2002RollForPart(partNo, rollData) {
  const key = `blo_2002_roll_part_${partNo}`;
  try {
    localStorage.setItem(key, JSON.stringify(rollData));
  } catch(e) {
    localStorage.setItem(key, JSON.stringify(rollData.slice(0, 500)));
  }

  // Trigger Firebase Cloud Sync asynchronously
  if (typeof sync2002RollToFirebase === 'function') {
    sync2002RollToFirebase(partNo, rollData);
  }
}

// ─── SMART MERGE & UPSERT LOGIC (NO DUPLICATES) ──────────────────────────
function mergeVoterLists(existingList, newList) {
  if (!existingList || existingList.length === 0) {
    return { mergedList: newList, updatedCount: 0, insertedCount: newList.length };
  }

  const existingMap = new Map();
  existingList.forEach(v => {
    if (v.epicNo && v.epicNo.trim()) {
      existingMap.set(v.epicNo.trim().toUpperCase(), v);
    } else if (v.slNo) {
      existingMap.set(`SL_${v.slNo}`, v);
    }
  });

  let updatedCount = 0;
  let insertedCount = 0;

  const mergedList = newList.map(newV => {
    const key = (newV.epicNo && newV.epicNo.trim()) ? newV.epicNo.trim().toUpperCase() : `SL_${newV.slNo}`;
    const existing = existingMap.get(key);

    if (existing) {
      updatedCount++;
      return {
        ...newV,
        id: existing.id || newV.id,
        status: (existing.status && existing.status !== 'Unverified') ? existing.status : newV.status,
        mobile: existing.mobile || newV.mobile,
        remarks: existing.remarks || newV.remarks,
        isMapDone: existing.isMapDone || newV.isMapDone,
        isProgenyDone: existing.isProgenyDone || newV.isProgenyDone,
        ref2002Epic: existing.ref2002Epic || newV.ref2002Epic,
        photoUrl: (existing.photoUrl && existing.photoUrl.startsWith('idb:')) ? existing.photoUrl : (newV.photoUrl || existing.photoUrl)
      };
    } else {
      insertedCount++;
      return newV;
    }
  });

  return { mergedList, updatedCount, insertedCount };
}

// ─── KANNADA TO ENGLISH TRANSLITERATION ENGINE (SYLLABIC & PHONETIC) ─────
function transliterateKannadaToEnglish(str) {
  if (!str) return '';

  const vowels = {
    'ಅ': 'a', 'ಆ': 'a', 'ಇ': 'i', 'ಈ': 'i', 'ಉ': 'u', 'ಊ': 'u', 'ಋ': 'ru',
    'ಎ': 'e', 'ಏ': 'e', 'ಐ': 'ai', 'ಒ': 'o', 'ಓ': 'o', 'ಔ': 'au', 'ಅಂ': 'am', 'ಅಃ': 'ah'
  };

  const consonants = {
    'ಕ': 'k', 'ಖ': 'kh', 'ಗ': 'g', 'ಘ': 'gh', 'ಙ': 'ng',
    'ಚ': 'ch', 'ಛ': 'chh', 'ಜ': 'j', 'ಝ': 'jh', 'ಞ': 'ny',
    'ಟ': 't', 'ಠ': 'th', 'ಡ': 'd', 'ಢ': 'dh', 'ಣ': 'n',
    'ತ': 't', 'ಥ': 'th', 'ದ': 'd', 'ಧ': 'dh', 'ನ': 'n',
    'ಪ': 'p', 'ಫ': 'ph', 'ಬ': 'b', 'ಭ': 'bh', 'ಮ': 'm',
    'ಯ': 'y', 'ರ': 'r', 'ಲ': 'l', 'ವ': 'v', 'ಶ': 'sh', 'ಷ': 'sh', 'ಸ': 's', 'ಹ': 'h', 'ಳ': 'l'
  };

  const matras = {
    'ಾ': 'a', 'ಿ': 'i', 'ೀ': 'i', 'ು': 'u', 'ೂ': 'u', 'ೃ': 'ru',
    'ೆ': 'e', 'ೇ': 'e', 'ೈ': 'ai', 'ೊ': 'o', 'ೋ': 'o', 'ೌ': 'au',
    'ಂ': 'm', 'ಃ': 'h'
  };

  let res = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const next = str[i + 1];

    if (consonants[ch]) {
      const cSound = consonants[ch];
      if (next && matras[next]) {
        res += cSound + matras[next];
        i++; // skip matra
      } else if (next === '್') {
        res += cSound;
        i++; // skip virama
      } else {
        res += cSound + 'a'; // inherent vowel 'a'
      }
    } else if (vowels[ch]) {
      res += vowels[ch];
    } else if (matras[ch]) {
      res += matras[ch];
    } else if (ch !== '್') {
      res += ch;
    }
  }

  const base = res.toLowerCase();
  
  // Generate phonetic spelling variations (e.g. v -> w, th -> t, sh -> s)
  let var1 = base.replace(/v/g, 'w').replace(/th/g, 't');
  let var2 = base.replace(/w/g, 'v').replace(/t/g, 'th');
  let var3 = base.replace(/sh/g, 's');

  // Also build compact version without internal 'a's
  let compact = base.replace(/a/g, '');

  return (base + ' ' + compact + ' ' + var1 + ' ' + var2 + ' ' + var3).toLowerCase();
}

// ─── ENGLISH TO KANNADA LIVE TRANSLITERATION ENGINE ──────────────────
function transliterateEnglishToKannada(str) {
  if (!str) return '';

  const dictionary = {
    'manoj': 'ಮನೋಜ್',
    'kumar': 'ಕುಮಾರ್',
    'basava': 'ಬಸವ',
    'basavaraj': 'ಬಸವರಾಜ್',
    'basavaraja': 'ಬಸವರಾಜ',
    'mallikarjun': 'ಮಲ್ಲಿಕಾರ್ಜುನ',
    'mallikarjuna': 'ಮಲ್ಲಿಕಾರ್ಜುನ',
    'pujari': 'ಪೂಜಾರಿ',
    'lakshmi': 'ಲಕ್ಷ್ಮಿ',
    'laxmi': 'ಲಕ್ಷ್ಮಿ',
    'savitri': 'ಸಾವಿತ್ರಿ',
    'sawitri': 'ಸಾವಿತ್ರಿ',
    'tayappa': 'ತಾಯಪ್ಪ',
    'thayappa': 'ತಾಯಪ್ಪ',
    'monayya': 'ಮೋನಯ್ಯ',
    'mona': 'ಮೋನಯ್ಯ',
    'ramesh': 'ರಮೇಶ್',
    'suresh': 'ಸುರೇಶ್',
    'mahesh': 'ಮಹೇಶ್',
    'maheshwari': 'ಮಹೇಶ್ವರಿ',
    'anjaneyya': 'ಅಂಜನೇಯ್ಯ',
    'rajesh': 'ರಾಜೇಶ್',
    'venkatesh': 'ವೆಂಕಟೇಶ್',
    'shiva': 'ಶಿವ',
    'shivakumar': 'ಶಿವಕುಮಾರ್'
  };

  let clean = str.trim().toLowerCase();
  let words = clean.split(/\s+/);
  let resultWords = words.map(w => {
    if (dictionary[w]) return dictionary[w];

    let res = '';
    let i = 0;
    while (i < w.length) {
      let sub2 = w.substr(i, 2);
      let sub3 = w.substr(i, 3);

      if (sub3 === 'ksh') { res += 'ಕ್ಷ'; i += 3; continue; }
      if (sub2 === 'kh') { res += 'ಖ'; i += 2; continue; }
      if (sub2 === 'gh') { res += 'ಘ'; i += 2; continue; }
      if (sub2 === 'ch') { res += 'ಚ'; i += 2; continue; }
      if (sub2 === 'jh') { res += 'ಝ'; i += 2; continue; }
      if (sub2 === 'th') { res += 'ತ'; i += 2; continue; }
      if (sub2 === 'dh') { res += 'ಧ'; i += 2; continue; }
      if (sub2 === 'ph') { res += 'ಫ'; i += 2; continue; }
      if (sub2 === 'bh') { res += 'ಭ'; i += 2; continue; }
      if (sub2 === 'sh') { res += 'ಶ'; i += 2; continue; }
      if (sub2 === 'ee') { res += 'ೀ'; i += 2; continue; }
      if (sub2 === 'oo') { res += 'ೂ'; i += 2; continue; }
      if (sub2 === 'ai') { res += 'ೈ'; i += 2; continue; }
      if (sub2 === 'au') { res += 'ೌ'; i += 2; continue; }

      let c = w[i];
      if (c === 'a') { res += 'ಾ'; }
      else if (c === 'i') { res += 'ಿ'; }
      else if (c === 'u') { res += 'ು'; }
      else if (c === 'e') { res += 'ೆ'; }
      else if (c === 'o') { res += 'ೊ'; }
      else if (c === 'k') { res += 'ಕ'; }
      else if (c === 'g') { res += 'ಗ'; }
      else if (c === 'j') { res += 'ಜ'; }
      else if (c === 't') { res += 'ತ'; }
      else if (c === 'd') { res += 'ದ'; }
      else if (c === 'n') { res += 'ನ'; }
      else if (c === 'p') { res += 'ಪ'; }
      else if (c === 'b') { res += 'ಬ'; }
      else if (c === 'm') { res += 'ಮ'; }
      else if (c === 'y') { res += 'ಯ'; }
      else if (c === 'r') { res += 'ರ'; }
      else if (c === 'l') { res += 'ಲ'; }
      else if (c === 'v' || c === 'w') { res += 'ವ'; }
      else if (c === 's') { res += 'ಸ'; }
      else if (c === 'h') { res += 'ಹ'; }
      else { res += c; }
      i++;
    }
    return res;
  });

  return resultWords.join(' ');
}

function clearAllPortalData() {
  if (confirm("ನಿಜವಾಗಲೂ ಎಲ್ಲಾ ಮತದಾರರ ಡೇಟಾವನ್ನು ರಿಸೆಟ್ ಮಾಡಬೇಕೆ? (Clear all data?)")) {
    Object.keys(localStorage).forEach(key => {
      if (key.startsWith("voters_v5_") || key.startsWith("blo_part_")) {
        localStorage.removeItem(key);
      }
    });
    try { indexedDB.deleteDatabase("BLO_Voter_App_DB_V5"); } catch (e) {}
    showToast("ಎಲ್ಲಾ ಡೇಟಾ ತೆರವುಗೊಳಿಸಲಾಗಿದೆ.", "info");
    setTimeout(() => window.location.reload(), 600);
  }
}

// ─── TOAST NOTIFICATION ────────────────────────────────────────────────
function showToast(message, type = "info") {
  let container = document.getElementById("toastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "toastContainer";
    container.style.cssText = "position: fixed; bottom: 24px; right: 24px; z-index: 9999; display: flex; flex-direction: column; gap: 10px;";
    document.body.appendChild(container);
  }
  const toast = document.createElement("div");
  toast.style.cssText = `padding: 12px 20px; border-radius: 10px; font-weight: 600; font-size: 14px; color: #fff; background: ${type==='success'?'#16a34a':(type==='error'?'#dc2626':'#2563eb')}; box-shadow: 0 8px 20px rgba(0,0,0,0.15); transition: all 0.3s ease;`;
  toast.innerHTML = `<span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

document.addEventListener("DOMContentLoaded", () => {
  loadSessionData();
});
