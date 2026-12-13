import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyAD6xZutFxkL4-3bBC7Qzp-vWckmHO5eBI",
  authDomain: "homleague-4th-season.firebaseapp.com",
  databaseURL: "https://homleague-4th-season-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "homleague-4th-season",
  storageBucket: "homleague-4th-season.firebasestorage.app",
  messagingSenderId: "901123896240",
  appId: "1:901123896240:web:6eadc23e2bfe9feff05c75"
};

const app = initializeApp(firebaseConfig);

export const db = getDatabase(app);
export const auth = getAuth(app);
