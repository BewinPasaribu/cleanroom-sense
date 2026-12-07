/* Konfigurasi Firebase: isi dari Firebase Console → Project settings → Your apps.
   apiKey bukan rahasia: keamanan data dijaga oleh Firebase Authentication + Security Rules (fb/deploy/*.rules). */
window.GS_FB_CONFIG = {
  apiKey: "ISI_API_KEY",
  authDomain: "proyek-firebase-anda.firebaseapp.com",
  projectId: "proyek-firebase-anda",
  storageBucket: "proyek-firebase-anda.firebasestorage.app",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000"
};

/* Tempat menyimpan foto instrumen:
   "firestore" = di database (paket gratis Spark, cocok untuk uji coba/presentasi)
   "storage"   = di Firebase Storage (paket Blaze; deploy dengan: firebase deploy --config firebase-dengan-storage.json) */
window.GS_FB_FOTO = "firestore";
