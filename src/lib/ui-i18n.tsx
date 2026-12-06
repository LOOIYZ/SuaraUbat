"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { MealRelation, ScheduleSlot } from "./schedule-types";
import { schedulePushSync } from "./push-client";

export type UiLanguage = "en" | "ms" | "zh" | "ta";

export const UI_LANG_KEY = "suaraubat:ui-lang:v1";

export const uiLanguageOptions: ReadonlyArray<{
  key: UiLanguage;
  short: string;
  label: string;
  locale: string;
}> = [
  { key: "en", short: "EN", label: "English", locale: "en-MY" },
  { key: "ms", short: "BM", label: "Bahasa Melayu", locale: "ms-MY" },
  { key: "zh", short: "中", label: "华语", locale: "zh-CN" },
  { key: "ta", short: "த", label: "தமிழ்", locale: "ta-IN" },
];

export type UiCopy = {
  locale: string;
  footer: string;
  nav: { scan: string; myMeds: string };
  header: { tutorial: string; switchLang: string };
  install: {
    button: string;
    buttonAria: string;
    sheetTitle: string;
    sheetSubtitle: string;
    iosStep1: string;
    iosStep2: string;
    iosStep3: string;
    otherStep1: string;
    otherStep2: string;
    close: string;
  };
  scan: {
    eyebrow: string;
    titleLine1: string;
    titleAccent: string;
    subtitle: string;
    guideLine1: string;
    guideLine2: string;
    scanBtn: string;
    scanBtnSub: string;
    sourceSheetTitle: string;
    takePhoto: string;
    takePhotoSub: string;
    choosePhoto: string;
    choosePhotoSub: string;
    readingLabel: string;
    verifyingLabel: string;
    stage1Title: string;
    stage1Sub: string;
    stage2Title: string;
    stage2Sub: string;
    tip: string;
    sampleTitle: string;
    sampleSub: string;
    tryScan: string;
    viewPhoto: string;
    scanThisSample: string;
    close: string;
    labelPhoto: string;
    sampleBagTitle: string;
    dosageLabel: string;
    mealRuleLabel: string;
    playVoice: string;
    playVoiceSub: string;
    addToSchedule: string;
    addingToSchedule: string;
    savedToSchedule: string;
    viewMyMeds: string;
  };
  today: {
    titlePrefix: string;
    titleAccent: string;
    alarmsTitle: string;
    alarmsSub: string;
    activeSuffix: string;
    dosesTaken: string;
    allDone: string;
    emptyTitle: string;
    emptyBody: string;
    addMedicine: string;
    loadSample: string;
    loadingSample: string;
    noMedsInSlot: string;
    medsCount: string;
    showMeds: string;
    hideMeds: string;
    alarmOn: string;
    alarmOff: string;
    takenBtn: string;
    saving: string;
    takenDone: string;
    takenAt: string;
    undo: string;
    pillPhotoEyebrow: string;
  };
  sheet: {
    addPrefix: string;
    editPrefix: string;
    accent: string;
    nameLabel: string;
    dosageLabel: string;
    dosageHint: string;
    photoLabel: string;
    photoHint: string;
    addPhoto: string;
    processingPhoto: string;
    changePhoto: string;
    removePhoto: string;
    whenLabel: string;
    mealLabel: string;
    save: string;
    deleteBtn: string;
    confirmDelete: string;
  };
  reminders: {
    back: string;
    eyebrow: string;
    titlePrefix: string;
    titleAccent: string;
    subtitle: string;
    soundTitle: string;
    soundActive: string;
    soundBlocked: string;
    soundPrompt: string;
    statusReady: string;
    statusLocked: string;
    enableBtn: string;
    testChimeBtn: string;
    alarmTimesTitle: string;
    alarmTimesSub: string;
    testReminder: string;
    openingTest: string;
    voiceTitle: string;
    voiceSub: string;
    previewVoice: string;
    soundActiveFeedback: string;
    soundBlockedFeedback: string;
    audioUnlockFailed: string;
    alarmOff: string;
    noUntakenMeds: string;
    voicePlaybackFailed: string;
    voiceUnavailable: string;
    calendarTitle: string;
    calendarSub: string;
    calendarBtn: string;
    calendarExported: string;
  };
  reminderDialog: {
      testEyebrow: string;
      eyebrow: string;
      titlePrefix: string;
      countLine: string;
      allDone: string;
      listenAgain: string;
      snooze: string;
      close: string;
      notificationTitle: string;
      tapToHear: string;
    };
  review: {
    bannerTitle: string;
    bannerSub: string;
    bannerSubPaused: string;
    confirm: string;
    rescan: string;
    confirmedNote: string;
    playVoicePaused: string;
    playVoicePausedSub: string;
    dosageSavedLocal: string;
    dosageSavedSession: string;
    confirmedFeedback: string;
    sampleLoadError: string;
    viewScannedPhoto: string;
    scannedPhotoAlt: string;
  };
  slots: Record<ScheduleSlot, string>;
  meals: Record<MealRelation, string>;
  tour: {
    stepLabel: string;
    skip: string;
    next: string;
    done: string;
    scan: [
      { title: string; body: string },
      { title: string; body: string },
      { title: string; body: string },
    ];
    today: [
      { title: string; body: string },
      { title: string; body: string },
      { title: string; body: string },
      { title: string; body: string },
    ];
  };
};

const dictionary: Record<UiLanguage, UiCopy> = {
  en: {
    locale: "en-MY",
    footer: "For translation & reminders only. Follow your doctor's instructions.",
    nav: { scan: "Scan", myMeds: "My Meds" },
    header: { tutorial: "Guide", switchLang: "Change UI language" },
    install: {
      button: "Install",
      buttonAria: "Install SuaraUbat app",
      sheetTitle: "Install SuaraUbat",
      sheetSubtitle: "Add SuaraUbat to your home screen for quick access and full-screen medicine reminders.",
      iosStep1: "Tap the Share button at the bottom of Safari.",
      iosStep2: "Scroll down and tap \"Add to Home Screen\".",
      iosStep3: "Tap \"Add\" in the top corner to install.",
      otherStep1: "Open your browser menu (⋮) or look for the install icon in the address bar.",
      otherStep2: "Select \"Install app\" or \"Add to Home screen\".",
      close: "Got it",
    },
    scan: {
      eyebrow: "",
      titleLine1: "Take a photo of your",
      titleAccent: "medicine bag.",
      subtitle: "We'll read it to you.",
      guideLine1: "Keep the whole",
      guideLine2: "label in view.",
      scanBtn: "Scan Medicine",
      scanBtnSub: "Take or choose a photo",
      sourceSheetTitle: "Add Medicine Photo",
      takePhoto: "Take Photo",
      takePhotoSub: "Open rear camera",
      choosePhoto: "Choose Photo",
      choosePhotoSub: "Pick from photo gallery",
      readingLabel: "Reading medicine label…",
      verifyingLabel: "Fact-checking medicine safety…",
      stage1Title: "Reading medicine label…",
      stage1Sub: "Extracting handwritten medicine name, dosage & checkboxes",
      stage2Title: "Verifying accuracy & safety…",
      stage2Sub: "Auditing drug strength, indication & clinical safety rules",
      tip: "Use good lighting and avoid glare.",
      sampleTitle: "No clinic bag nearby?",
      sampleSub: "View or scan our real Malaysian clinic sample bag.",
      tryScan: "Try scan",
      viewPhoto: "View photo",
      scanThisSample: "Scan this sample",
      close: "Close",
      labelPhoto: "Label Photo",
      sampleBagTitle: "Sample clinic medicine bag",
      dosageLabel: "Dosage",
      mealRuleLabel: "Meal rule",
      playVoice: "Play Voice",
      playVoiceSub: "Listen aloud",
      addToSchedule: "Save to My Meds",
      addingToSchedule: "Saving to schedule…",
      savedToSchedule: "Saved to your schedule.",
      viewMyMeds: "View My Meds",
    },
    today: {
      titlePrefix: "Today's",
      titleAccent: "medicines",
      alarmsTitle: "Alarm Schedule",
      alarmsSub: "Alarms & voice",
      activeSuffix: "active",
      dosesTaken: "doses taken",
      allDone: "All medicines taken for today.",
      emptyTitle: "No medicines yet",
      emptyBody: "Scan a medicine bag label or add one manually to get started.",
      addMedicine: "Add medicine",
      loadSample: "Load sample schedule",
      loadingSample: "Loading sample…",
      noMedsInSlot: "No medicines for this time.",
      medsCount: "medicines",
      showMeds: "Show",
      hideMeds: "Hide",
      alarmOn: "Alarm on",
      alarmOff: "Alarm off",
      takenBtn: "Mark as Taken",
      saving: "Saving…",
      takenDone: "Taken",
      takenAt: "Taken at",
      undo: "Undo",
      pillPhotoEyebrow: "Pill Reference Photo",
    },
    sheet: {
      addPrefix: "Add",
      editPrefix: "Edit",
      accent: "medicine",
      nameLabel: "Medicine name",
      dosageLabel: "Dosage (how many)",
      dosageHint: 'Start with a number for clarity, e.g. "1 tablet".',
      photoLabel: "Pill / Foil Photo",
      photoHint: "Optional — helps seniors recognize the pill or blister pack.",
      addPhoto: "Take / Choose Photo",
      processingPhoto: "Processing photo…",
      changePhoto: "Change",
      removePhoto: "Remove",
      whenLabel: "When to take",
      mealLabel: "Meal rule",
      save: "Save",
      deleteBtn: "Delete medicine",
      confirmDelete: "Tap again to confirm delete",
    },
    reminders: {
      back: "Back to My Meds",
      eyebrow: "Alarms & Voice",
      titlePrefix: "Reminder",
      titleAccent: "times",
      subtitle: "Set daily alarm times and voice language for morning, afternoon, and night.",
      soundTitle: "Sound & notifications",
      soundActive: "Active while this SuaraUbat tab is open.",
      soundBlocked: "Notifications are blocked in browser settings. You can still unlock sound below.",
      soundPrompt: "Tap once to allow alarm chimes and pop-up notifications.",
      statusReady: "Sound ready",
      statusLocked: "Sound locked",
      enableBtn: "Enable Alerts",
      testChimeBtn: "Test chime",
      alarmTimesTitle: "Alarm times",
      alarmTimesSub: "Malaysia Time (MYT) · Tap a time to change",
      testReminder: "Test reminder",
      openingTest: "Opening test…",
      voiceTitle: "Auto-voice language",
      voiceSub: "Spoken language when an alarm rings",
      previewVoice: "Preview voice",
      soundActiveFeedback: "Sound and alerts enabled.",
      soundBlockedFeedback: "Sound enabled; browser notifications are blocked.",
      audioUnlockFailed: "Audio could not be unlocked on this browser.",
      alarmOff: "Off",
      noUntakenMeds: "No untaken medicines scheduled for {slot}.",
      voicePlaybackFailed: "Voice playback failed.",
      voiceUnavailable: "Voice unavailable on this browser.",
      calendarTitle: "Phone Calendar Backup",
      calendarSub: "Add daily recurring Morning, Afternoon & Night alarms directly into Google / Apple Calendar (works 100% offline).",
      calendarBtn: "Add to Phone Calendar (.ics)",
      calendarExported: "Calendar file downloaded — open it to add daily alarms to your phone.",
    },
    reminderDialog: {
      testEyebrow: "Test",
      eyebrow: "Reminder",
      titlePrefix: "Medicine time",
      countLine: "{count} medicine(s) to take",
      allDone: "Well done! All taken.",
      listenAgain: "Listen again",
      snooze: "{minutes} min more",
      close: "Close",
      notificationTitle: "Medicine time · {slot}",
      tapToHear: "Tap to Hear Instructions",
    },
    review: {
      bannerTitle: "Please check the medicine name with a pharmacist or doctor",
      bannerSub: "Verify the medicine name and dosage with a pharmacist or doctor.",
      bannerSubPaused: "Voice playback is paused until you confirm or rescan.",
      confirm: "I have checked",
      rescan: "Rescan",
      confirmedNote: "Label confirmed",
      playVoicePaused: "Play Voice (Paused)",
      playVoicePausedSub: "Paused — confirm the label above or rescan first",
      dosageSavedLocal: "Dosage text saved on this device.",
      dosageSavedSession: "Dosage text confirmed for this session.",
      confirmedFeedback: "Confirmed — you can now tap Play Voice.",
      sampleLoadError: "Could not load the sample clinic bag.",
      viewScannedPhoto: "View scanned label photo",
      scannedPhotoAlt: "Scanned label photo",
    },
    slots: { morning: "Morning", afternoon: "Afternoon", night: "Night", as_needed: "As needed" },
    meals: { before_meal: "Before meal", after_meal: "After meal", anytime: "Any time" },
    tour: {
      stepLabel: "Guide",
      skip: "Skip",
      next: "Next",
      done: "Got it",
      scan: [
        {
          title: "Scan Medicine Bag",
          body: "Tap here to snap a clinic medicine bag or pick a photo. SuaraUbat reads and speaks it in 4 languages.",
        },
        {
          title: "Try Sample Bag",
          body: "No medicine bag nearby? View or test our real handwritten clinic bag sample in one tap.",
        },
        {
          title: "My Medicines & Alarms",
          body: "View Morning, Afternoon & Night schedules, tap Taken, check pill photos, and set voice alarms.",
        },
      ],
      today: [
        {
          title: "Voice Alarms & Reminders",
          body: "Tap here to customize Morning, Afternoon & Night alarms and test the chime & voice pop-up.",
        },
        {
          title: "One-Tap Taken Tracker",
          body: "Tap this big button after taking each dose so seniors never double-dose or forget.",
        },
        {
          title: "Add Medicine & Pill Photo",
          body: "Tap + to add a medicine manually, pick meal timing, and attach a visual pill/foil photo.",
        },
        {
          title: "Load Sample Schedule",
          body: "Want to explore right away? Tap here to load 3 sample medicines with a reference photo.",
        },
      ],
    },
  },
  ms: {
    locale: "ms-MY",
    footer: "Untuk terjemahan & peringatan sahaja. Ikut arahan doktor.",
    nav: { scan: "Imbas", myMeds: "Ubat Saya" },
    header: { tutorial: "Panduan", switchLang: "Tukar bahasa paparan" },
    install: {
      button: "Pasang",
      buttonAria: "Pasang aplikasi SuaraUbat",
      sheetTitle: "Pasang SuaraUbat",
      sheetSubtitle: "Tambah SuaraUbat ke skrin utama anda untuk akses pantas dan peringatan ubat skrin penuh.",
      iosStep1: "Tekan butang Kongsi (Share) di bahagian bawah Safari.",
      iosStep2: "Tatal ke bawah dan tekan \"Add to Home Screen\".",
      iosStep3: "Tekan \"Add\" di penjuru atas untuk memasang.",
      otherStep1: "Buka menu pelayar anda (⋮) atau cari ikon pasang di bar alamat.",
      otherStep2: "Pilih \"Install app\" atau \"Tambah ke skrin utama\".",
      close: "Faham",
    },
    scan: {
      eyebrow: "",
      titleLine1: "Ambil gambar",
      titleAccent: "beg ubat anda.",
      subtitle: "Kami akan bacakannya untuk anda.",
      guideLine1: "Pastikan seluruh",
      guideLine2: "label jelas.",
      scanBtn: "Imbas Ubat",
      scanBtnSub: "Ambil atau pilih gambar",
      sourceSheetTitle: "Tambah Gambar Ubat",
      takePhoto: "Ambil Gambar",
      takePhotoSub: "Buka kamera belakang",
      choosePhoto: "Pilih Gambar",
      choosePhotoSub: "Pilih dari galeri foto",
      readingLabel: "Membaca label ubat…",
      verifyingLabel: "Menyemak keselamatan ubat…",
      stage1Title: "Membaca label ubat…",
      stage1Sub: "Mengekstrak nama ubat tulisan tangan, dos & kotak semak",
      stage2Title: "Menyemak ketepatan & keselamatan…",
      stage2Sub: "Mengaudit kekuatan ubat, indikasi & peraturan keselamatan klinikal",
      tip: "Gunakan cahaya yang baik dan elakkan silau.",
      sampleTitle: "Tiada beg ubat berdekatan?",
      sampleSub: "Lihat atau imbas contoh beg ubat klinik kami.",
      tryScan: "Cuba imbas",
      viewPhoto: "Lihat foto",
      scanThisSample: "Imbas contoh ini",
      close: "Tutup",
      labelPhoto: "Gambar Label",
      sampleBagTitle: "Contoh beg ubat klinik",
      dosageLabel: "Dos",
      mealRuleLabel: "Waktu makan",
      playVoice: "Dengar Suara",
      playVoiceSub: "Mainkan arahan suara",
      addToSchedule: "Simpan ke Ubat Saya",
      addingToSchedule: "Menyimpan ke jadual…",
      savedToSchedule: "Disimpan ke jadual anda.",
      viewMyMeds: "Lihat Ubat Saya",
    },
    today: {
      titlePrefix: "Ubat",
      titleAccent: "hari ini",
      alarmsTitle: "Masa Peringatan",
      alarmsSub: "Penggera & suara",
      activeSuffix: "aktif",
      dosesTaken: "dos diambil",
      allDone: "Semua ubat sudah diambil hari ini.",
      emptyTitle: "Belum ada ubat",
      emptyBody: "Imbas label ubat anda atau tambah secara manual untuk mula.",
      addMedicine: "Tambah ubat",
      loadSample: "Muat contoh jadual",
      loadingSample: "Memuatkan contoh…",
      noMedsInSlot: "Tiada ubat untuk waktu ini.",
      medsCount: "ubat",
      showMeds: "Tunjuk",
      hideMeds: "Sembunyi",
      alarmOn: "Peringatan on",
      alarmOff: "Peringatan off",
      takenBtn: "Sudah Makan",
      saving: "Menyimpan…",
      takenDone: "Sudah diambil",
      takenAt: "Diambil pada",
      undo: "Batal",
      pillPhotoEyebrow: "Rujukan Visual Pil",
    },
    sheet: {
      addPrefix: "Tambah",
      editPrefix: "Ubah",
      accent: "ubat",
      nameLabel: "Nama ubat",
      dosageLabel: "Dos (berapa biji)",
      dosageHint: 'Mulakan dengan nombor supaya jelas, cth. "1 biji".',
      photoLabel: "Foto pil / bungkusan",
      photoHint: "Pilihan — bantu warga emas cam rupa pil atau papan ubat.",
      addPhoto: "Ambil / Pilih Foto",
      processingPhoto: "Memproses foto…",
      changePhoto: "Tukar",
      removePhoto: "Padam",
      whenLabel: "Waktu makan ubat",
      mealLabel: "Hubungan dengan makan",
      save: "Simpan",
      deleteBtn: "Padam ubat",
      confirmDelete: "Tekan sekali lagi untuk padam",
    },
    reminders: {
      back: "Kembali ke Ubat Saya",
      eyebrow: "Penggera & Suara",
      titlePrefix: "Masa",
      titleAccent: "peringatan",
      subtitle: "Tetapkan waktu bunyi dan suara untuk ubat pagi, tengah hari dan malam.",
      soundTitle: "Bunyi & notifikasi",
      soundActive: "Peringatan aktif selagi tab SuaraUbat dibuka.",
      soundBlocked: "Notifikasi disekat dalam tetapan pelayar. Bunyi masih boleh diaktifkan di bawah.",
      soundPrompt: "Tekan sekali untuk membenarkan bunyi loceng dan notifikasi.",
      statusReady: "Bunyi sedia",
      statusLocked: "Bunyi belum diaktifkan",
      enableBtn: "Hidupkan Peringatan",
      testChimeBtn: "Uji loceng",
      alarmTimesTitle: "Waktu penggera",
      alarmTimesSub: "Zon masa Malaysia (MYT) · Tekan masa untuk ubah",
      testReminder: "Uji peringatan",
      openingTest: "Membuka ujian…",
      voiceTitle: "Bahasa suara automatik",
      voiceSub: "Bahasa suara apabila penggera berbunyi",
      previewVoice: "Dengar contoh suara",
      soundActiveFeedback: "Peringatan bunyi & notifikasi diaktifkan.",
      soundBlockedFeedback: "Bunyi peringatan aktif, tetapi notifikasi pelayar disekat.",
      audioUnlockFailed: "Bunyi tidak dapat diaktifkan pada pelayar ini.",
      alarmOff: "Dimatikan",
      noUntakenMeds: "Tiada ubat belum diambil untuk waktu {slot}.",
      voicePlaybackFailed: "Suara tidak dapat dimainkan.",
      voiceUnavailable: "Suara tidak disokong pada pelayar ini.",
      calendarTitle: "Sandaran Kalendar Telefon",
      calendarSub: "Tambah penggera harian Pagi, Tengah Hari & Malam ke Google / Apple Calendar (berfungsi 100% luar talian).",
      calendarBtn: "Tambah ke Kalendar Telefon (.ics)",
      calendarExported: "Fail kalendar dimuat turun — buka fail tersebut untuk simpan penggera harian.",
    },
    reminderDialog: {
      testEyebrow: "Ujian",
      eyebrow: "Peringatan",
      titlePrefix: "Masa ubat",
      countLine: "{count} ubat perlu diambil",
      allDone: "Bagus! Semua sudah diambil.",
      listenAgain: "Dengar lagi",
      snooze: "{minutes} minit lagi",
      close: "Tutup",
      notificationTitle: "Masa ubat {slot}",
      tapToHear: "Tekan untuk Dengar Arahan",
    },
    review: {
      bannerTitle: "Sila semak nama ubat bersama ahli farmasi / doktor",
      bannerSub: "Sila sahkan nama ubat dan dos dengan ahli farmasi atau doktor.",
      bannerSubPaused: "Suara dijeda sehingga anda sahkan atau imbas semula.",
      confirm: "Saya sudah semak",
      rescan: "Imbas semula",
      confirmedNote: "Label disahkan",
      playVoicePaused: "Dengar Suara (Dijeda)",
      playVoicePausedSub: "Dijeda — sahkan label di atas atau imbas semula dahulu",
      dosageSavedLocal: "Teks dos disimpan pada peranti ini.",
      dosageSavedSession: "Teks dos disahkan untuk sesi ini.",
      confirmedFeedback: "Disahkan. Anda kini boleh tekan Dengar Suara.",
      sampleLoadError: "Contoh beg ubat tidak dapat dimuatkan.",
      viewScannedPhoto: "Lihat gambar label diimbas",
      scannedPhotoAlt: "Foto label diimbas",
    },
    slots: { morning: "Pagi", afternoon: "Tengah Hari", night: "Malam", as_needed: "Bila Perlu" },
    meals: { before_meal: "Sebelum makan", after_meal: "Selepas makan", anytime: "Bila-bila masa" },
    tour: {
      stepLabel: "Panduan",
      skip: "Langkau",
      next: "Seterusnya",
      done: "Mula",
      scan: [
        {
          title: "Imbas Label Ubat",
          body: "Tekan sini untuk ambil gambar beg ubat atau pilih dari galeri. SuaraUbat akan baca & terjemah dalam 4 bahasa.",
        },
        {
          title: "Cuba Contoh Segera",
          body: "Tiada beg ubat di depan anda? Tekan sini untuk lihat atau imbas contoh beg ubat klinik sebenar.",
        },
        {
          title: "Ubat Saya & Peringatan",
          body: "Susun ubat mengikut Pagi, Tengah Hari & Malam, tandakan Sudah Makan, dan tetapkan penggera suara.",
        },
      ],
      today: [
        {
          title: "Masa Peringatan",
          body: "Tekan sini untuk tetapkan masa penggera Pagi, Tengah Hari & Malam serta uji bunyi & suara peringatan.",
        },
        {
          title: "Tandakan Sudah Makan",
          body: "Tekan butang besar ini selepas makan ubat supaya warga emas tidak terlupa atau termakan dua kali.",
        },
        {
          title: "Tambah Ubat & Foto Pil",
          body: "Tekan + untuk tambah ubat secara manual, pilih waktu makan, dan simpan foto pil atau papan ubat.",
        },
        {
          title: "Muat Contoh Jadual",
          body: "Ingin cuba segera? Tekan sini untuk memuatkan 3 contoh ubat lengkap dengan foto rujukan.",
        },
      ],
    },
  },
  zh: {
    locale: "zh-CN",
    footer: "仅供翻译与提醒用途，请遵照医生指示。",
    nav: { scan: "扫描", myMeds: "我的药物" },
    header: { tutorial: "指南", switchLang: "切换界面语言" },
    install: {
      button: "安装",
      buttonAria: "安装 SuaraUbat 应用",
      sheetTitle: "安装 SuaraUbat",
      sheetSubtitle: "将 SuaraUbat 添加到主屏幕，方便随时打开并接收全屏吃药提醒。",
      iosStep1: "点击 Safari 底部的“分享”按钮。",
      iosStep2: "向下滑动并点击“添加到主屏幕”。",
      iosStep3: "点击右上角的“添加”即可完成安装。",
      otherStep1: "打开浏览器菜单 (⋮)，或在地址栏中点击安装图标。",
      otherStep2: "选择“安装应用”或“添加到主屏幕”。",
      close: "知道了",
    },
    scan: {
      eyebrow: "",
      titleLine1: "拍下您的",
      titleAccent: "药袋照片。",
      subtitle: "我们会读给您听。",
      guideLine1: "请将完整标签",
      guideLine2: "置于画面内。",
      scanBtn: "扫描药袋",
      scanBtnSub: "拍照或从相册选择",
      sourceSheetTitle: "添加药袋照片",
      takePhoto: "拍照",
      takePhotoSub: "打开后置相机",
      choosePhoto: "选择照片",
      choosePhotoSub: "从相册中选择",
      readingLabel: "正在读取药袋标签…",
      verifyingLabel: "正在核对用药安全…",
      stage1Title: "正在读取药袋标签…",
      stage1Sub: "识别手写药名、剂量与勾选框",
      stage2Title: "正在核对准确性与安全性…",
      stage2Sub: "核查药物剂量、用途与临床安全规则",
      tip: "请在光线充足处拍摄，避免反光。",
      sampleTitle: "手边没有药袋？",
      sampleSub: "点击查看或直接测试真实诊所药袋示例。",
      tryScan: "立即测试",
      viewPhoto: "查看示例图",
      scanThisSample: "扫描此示例",
      close: "关闭",
      labelPhoto: "药袋照片",
      sampleBagTitle: "诊所药袋示例",
      dosageLabel: "剂量",
      mealRuleLabel: "服药时间",
      playVoice: "播放语音",
      playVoiceSub: "朗读服药说明",
      addToSchedule: "保存到我的药物",
      addingToSchedule: "正在保存…",
      savedToSchedule: "已保存到您的服药计划。",
      viewMyMeds: "查看我的药物",
    },
    today: {
      titlePrefix: "今日",
      titleAccent: "用药",
      alarmsTitle: "提醒时间",
      alarmsSub: "闹钟与语音提醒",
      activeSuffix: "项开启",
      dosesTaken: "次已服",
      allDone: "今日所有药物已服用完毕。",
      emptyTitle: "暂无药物记录",
      emptyBody: "扫描药袋标签或手动添加药物即可开始。",
      addMedicine: "添加药物",
      loadSample: "加载示例计划",
      loadingSample: "正在加载示例…",
      noMedsInSlot: "此时段无需服药。",
      medsCount: "种药物",
      showMeds: "展开",
      hideMeds: "收起",
      alarmOn: "提醒已开",
      alarmOff: "提醒已关",
      takenBtn: "已服药",
      saving: "保存中…",
      takenDone: "已服用",
      takenAt: "服用时间",
      undo: "撤销",
      pillPhotoEyebrow: "药物外观参考",
    },
    sheet: {
      addPrefix: "添加",
      editPrefix: "编辑",
      accent: "药物",
      nameLabel: "药物名称",
      dosageLabel: "每次用量",
      dosageHint: '建议以数字开头，例如“1 粒”。',
      photoLabel: "药片 / 包装照片",
      photoHint: "选填 — 帮助长辈核对药片或铝箔包装外观。",
      addPhoto: "拍照 / 选择照片",
      processingPhoto: "正在处理照片…",
      changePhoto: "更换",
      removePhoto: "删除",
      whenLabel: "服药时段",
      mealLabel: "餐前 / 餐后",
      save: "保存",
      deleteBtn: "删除药物",
      confirmDelete: "再次点击确认删除",
    },
    reminders: {
      back: "返回我的药物",
      eyebrow: "闹钟与语音",
      titlePrefix: "提醒",
      titleAccent: "设置",
      subtitle: "设置早、中、晚服药提醒时间与自动播报语音。",
      soundTitle: "铃声与弹窗通知",
      soundActive: "保持 SuaraUbat 页面开启即可自动响铃。",
      soundBlocked: "浏览器通知已被拦截，但您仍可在下方启用铃声。",
      soundPrompt: "点击一次以启用提醒铃声与弹窗通知。",
      statusReady: "铃声已就绪",
      statusLocked: "铃声未启用",
      enableBtn: "启用提醒",
      testChimeBtn: "测试铃声",
      alarmTimesTitle: "闹钟时间",
      alarmTimesSub: "马来西亚时间 (MYT) · 点击时间即可修改",
      testReminder: "测试提醒弹窗",
      openingTest: "正在打开测试…",
      voiceTitle: "自动语音语言",
      voiceSub: "闹钟响起时自动朗读的语言",
      previewVoice: "试听语音",
      soundActiveFeedback: "铃声与通知已启用。",
      soundBlockedFeedback: "铃声已启用，但浏览器通知被拦截。",
      audioUnlockFailed: "此浏览器无法启用声音。",
      alarmOff: "已关",
      noUntakenMeds: "此时段没有待服用的药物。",
      voicePlaybackFailed: "语音播放失败。",
      voiceUnavailable: "此浏览器不支持语音。",
      calendarTitle: "手机日历每日提醒备份",
      calendarSub: "一键将早、中、晚每日重复提醒导入 Google / Apple 日历（完全离线可用）。",
      calendarBtn: "添加到手机日历 (.ics)",
      calendarExported: "已下载日历文件 — 打开即可将每日提醒添加到手机日历。",
    },
    reminderDialog: {
      testEyebrow: "测试",
      eyebrow: "提醒",
      titlePrefix: "服药时间",
      countLine: "有 {count} 种药物需要服用",
      allDone: "很好！全部已服用。",
      listenAgain: "再听一遍",
      snooze: "{minutes} 分钟后再提醒",
      close: "关闭",
      notificationTitle: "服药时间 · {slot}",
      tapToHear: "点按听取服药指示",
    },
    review: {
      bannerTitle: "请与药剂师或医生核对药名",
      bannerSub: "请与药剂师或医生确认药品名称和剂量。",
      bannerSubPaused: "语音播放已暂停，请先确认或重新扫描。",
      confirm: "我已核对",
      rescan: "重新扫描",
      confirmedNote: "标签已确认",
      playVoicePaused: "播放语音（已暂停）",
      playVoicePausedSub: "已暂停 — 请先确认上方标签或重新扫描",
      dosageSavedLocal: "剂量文字已保存在此设备上。",
      dosageSavedSession: "剂量文字已在本次会话中确认。",
      confirmedFeedback: "已确认 — 现在可以点击“播放语音”。",
      sampleLoadError: "无法加载示例药袋。",
      viewScannedPhoto: "查看已扫描的标签照片",
      scannedPhotoAlt: "已扫描的标签照片",
    },
    slots: { morning: "早上", afternoon: "中午", night: "晚上", as_needed: "需要时" },
    meals: { before_meal: "饭前", after_meal: "饭后", anytime: "任何时间" },
    tour: {
      stepLabel: "新手指南",
      skip: "跳过",
      next: "下一步",
      done: "开始使用",
      scan: [
        {
          title: "扫描药袋标签",
          body: "点击这里拍摄药袋或从相册选图，SuaraUbat 将自动识别并用 4 种语言朗读。",
        },
        {
          title: "一键体验示例",
          body: "手边没有药袋？点击这里查看或扫描真实诊所手写药袋示例。",
        },
        {
          title: "我的药物与提醒",
          body: "按早、中、晚查看用药，一键打卡“已服药”，并设置语音闹钟。",
        },
      ],
      today: [
        {
          title: "语音提醒设置",
          body: "点击这里自定义早、中、晚闹钟时间，并测试铃声与语音提醒弹窗。",
        },
        {
          title: "一键打卡已服药",
          body: "服药后点击大按钮记录，防止长辈漏服或重复服药。",
        },
        {
          title: "添加药物与药片照片",
          body: "点击添加按钮手动录入药物，并附上药片或铝箔板照片方便辨认。",
        },
        {
          title: "加载示例服药计划",
          body: "想马上体验？点击这里一键加载 3 种示例药物及参考照片。",
        },
      ],
    },
  },
  ta: {
    locale: "ta-IN",
    footer: "மொழிபெயர்ப்பு & நினைவூட்டலுக்கு மட்டுமே. மருத்துவர் அறிவுரையைப் பின்பற்றவும்.",
    nav: { scan: "ஸ்கேன்", myMeds: "என் மருந்து" },
    header: { tutorial: "வழிகாட்டி", switchLang: "மொழியை மாற்றவும்" },
    install: {
      button: "நிறுவு",
      buttonAria: "SuaraUbat செயலியை நிறுவுக",
      sheetTitle: "SuaraUbat செயலியை நிறுவுக",
      sheetSubtitle: "விரைவான அணுகல் மற்றும் மருந்து நினைவூட்டல்களுக்கு SuaraUbat-ஐ உங்கள் முகப்புத் திரையில் சேர்க்கவும்.",
      iosStep1: "Safari-யின் கீழே உள்ள பகிர் (Share) பொத்தானைத் தட்டவும்.",
      iosStep2: "கீழே நகர்த்தி \"Add to Home Screen\" என்பதைத் தட்டவும்.",
      iosStep3: "நிறுவ மேல் மூலையில் உள்ள \"Add\" என்பதைத் தட்டவும்.",
      otherStep1: "உலாவியின் மெனு (⋮) அல்லது முகவரிப் பட்டியில் உள்ள நிறுவு ஐகானைத் திறக்கவும்.",
      otherStep2: "\"Install app\" அல்லது \"Add to Home screen\" என்பதைத் தேர்ந்தெடுக்கவும்.",
      close: "புரிந்தது",
    },
    scan: {
      eyebrow: "",
      titleLine1: "உங்கள் மருந்துப் பையின்",
      titleAccent: "புகைப்படம் எடுங்கள்.",
      subtitle: "நாங்கள் உங்களுக்கு வாசித்துக் காட்டுவோம்.",
      guideLine1: "முழு லேபிளும்",
      guideLine2: "தெளிவாக இருக்கட்டும்.",
      scanBtn: "மருந்தை ஸ்கேன் செய்",
      scanBtnSub: "புகைப்படம் எடு அல்லது தேர்வு செய்",
      sourceSheetTitle: "மருந்துப் படம் சேர்",
      takePhoto: "புகைப்படம் எடு",
      takePhotoSub: "பின்பக்க கேமராவைத் திற",
      choosePhoto: "புகைப்படம் தேர்வு",
      choosePhotoSub: "படத்தொகுப்பிலிருந்து தேர்வு செய்",
      readingLabel: "லேபிளைப் படிக்கிறது…",
      verifyingLabel: "பாதுகாப்பைச் சரிபார்க்கிறது…",
      stage1Title: "மருந்து லேபிளைப் படிக்கிறது…",
      stage1Sub: "மருந்துப் பெயர், அளவு & குறியீடுகளைப் படிக்கிறது",
      stage2Title: "துல்லியம் & பாதுகாப்பைச் சரிபார்க்கிறது…",
      stage2Sub: "மருந்தின் அளவு & மருத்துவ விதிகளைச் சரிபார்க்கிறது",
      tip: "நல்ல வெளிச்சத்தைப் பயன்படுத்தி பிரதிபலிப்பைத் தவிர்க்கவும்.",
      sampleTitle: "மருந்துப் பை இல்லையா?",
      sampleSub: "மாதிரி மருந்துப் பையைப் பார்க்கவும் அல்லது ஸ்கேன் செய்யவும்.",
      tryScan: "மாதிரி ஸ்கேன்",
      viewPhoto: "படம் பார்",
      scanThisSample: "இந்த மாதிரியை ஸ்கேன் செய்",
      close: "மூடு",
      labelPhoto: "லேபிள் படம்",
      sampleBagTitle: "மாதிரி மருத்துவமனை மருந்துப் பை",
      dosageLabel: "அளவு",
      mealRuleLabel: "உணவு நேரம்",
      playVoice: "குரலில் கேள்",
      playVoiceSub: "வழிமுறையைக் கேட்கவும்",
      addToSchedule: "என் மருந்துகளில் சேமி",
      addingToSchedule: "சேமிக்கிறது…",
      savedToSchedule: "உங்கள் அட்டவணையில் சேமிக்கப்பட்டது.",
      viewMyMeds: "என் மருந்துகளைப் பார்",
    },
    today: {
      titlePrefix: "இன்றைய",
      titleAccent: "மருந்துகள்",
      alarmsTitle: "நினைவூட்டல் நேரம்",
      alarmsSub: "அலாரம் & குரல்",
      activeSuffix: "செயலில்",
      dosesTaken: "எடுக்கப்பட்டது",
      allDone: "இன்றைய அனைத்து மருந்துகளும் எடுக்கப்பட்டன.",
      emptyTitle: "மருந்துகள் இல்லை",
      emptyBody: "தொடங்க மருந்து லேபிளை ஸ்கேன் செய்யவும் அல்லது கைமுறையாக சேர்க்கவும்.",
      addMedicine: "மருந்து சேர்",
      loadSample: "மாதிரி அட்டவணையை ஏற்று",
      loadingSample: "ஏற்றுகிறது…",
      noMedsInSlot: "இந்த நேரத்திற்கு மருந்து இல்லை.",
      medsCount: "மருந்துகள்",
      showMeds: "காட்டு",
      hideMeds: "மறை",
      alarmOn: "அலாரம் ஆன்",
      alarmOff: "அலாரம் ஆஃப்",
      takenBtn: "எடுத்துக்கொண்டேன்",
      saving: "சேமிக்கிறது…",
      takenDone: "எடுக்கப்பட்டது",
      takenAt: "நேரம்",
      undo: "ரத்து செய்",
      pillPhotoEyebrow: "மாத்திரை பட குறிப்பு",
    },
    sheet: {
      addPrefix: "சேர்",
      editPrefix: "திருத்து",
      accent: "மருந்து",
      nameLabel: "மருந்தின் பெயர்",
      dosageLabel: "அளவு",
      dosageHint: 'தெளிவாக இருக்க எண்ணுடன் தொடங்கவும், எ.கா. "1 மாத்திரை".',
      photoLabel: "மாத்திரை / அட்டை படம்",
      photoHint: "விருப்பம் — மாத்திரையை அடையாளம் காண உதவும்.",
      addPhoto: "படம் எடு / தேர்வு செய்",
      processingPhoto: "செயலாக்குகிறது…",
      changePhoto: "மாற்று",
      removePhoto: "நீக்கு",
      whenLabel: "எடுக்கும் நேரம்",
      mealLabel: "உணவு விதி",
      save: "சேமி",
      deleteBtn: "மருந்தை நீக்கு",
      confirmDelete: "நீக்க மீண்டும் தட்டவும்",
    },
    reminders: {
      back: "என் மருந்துகளுக்குத் திரும்பு",
      eyebrow: "அலாரம் & குரல்",
      titlePrefix: "நினைவூட்டல்",
      titleAccent: "நேரங்கள்",
      subtitle: "காலை, மதியம் மற்றும் இரவு அலாரம் நேரங்களையும் குரல் மொழியையும் அமைக்கவும்.",
      soundTitle: "ஒலி & அறிவிப்புகள்",
      soundActive: "இந்தப் பக்கம் திறந்திருக்கும்போது நினைவூட்டல்கள் செயல்படும்.",
      soundBlocked: "அறிவிப்புகள் தடுக்கப்பட்டுள்ளன; கீழே ஒலியை இயக்கலாம்.",
      soundPrompt: "அலாரம் ஒலி மற்றும் அறிவிப்புகளை அனுமதிக்க ஒருமுறை தட்டவும்.",
      statusReady: "ஒலி தயார்",
      statusLocked: "ஒலி இயக்கப்படவில்லை",
      enableBtn: "நினைவூட்டலை இயக்கு",
      testChimeBtn: "ஒலியைச் சோதி",
      alarmTimesTitle: "அலாரம் நேரங்கள்",
      alarmTimesSub: "மலேசியா நேரம் (MYT) · மாற்ற நேரத்தைத் தட்டவும்",
      testReminder: "நினைவூட்டலைச் சோதி",
      openingTest: "திறக்கிறது…",
      voiceTitle: "தானியங்கி குரல் மொழி",
      voiceSub: "அலாரம் ஒலிக்கும்போது பேசும் மொழி",
      previewVoice: "குரலைக் கேள்",
      soundActiveFeedback: "ஒலி மற்றும் அறிவிப்புகள் இயக்கப்பட்டுள்ளன.",
      soundBlockedFeedback: "ஒலி இயக்கப்பட்டுள்ளது; உலாவி அறிவிப்புகள் தடுக்கப்பட்டுள்ளன.",
      audioUnlockFailed: "இந்த உலாவியில் ஒலியை இயக்க முடியவில்லை.",
      alarmOff: "அணைக்கப்பட்டது",
      noUntakenMeds: "இந்த நேரத்தில் எடுக்காத மருந்துகள் இல்லை.",
      voicePlaybackFailed: "குரல் இயக்க முடியவில்லை.",
      voiceUnavailable: "இந்த உலாவியில் குரல் ஆதரவு இல்லை.",
      calendarTitle: "தொலைபேசி காலண்டர் காப்பு",
      calendarSub: "காலை, மதியம் & இரவு தினசரி நினைவூட்டல்களை Google / Apple Calendar-இல் சேர்க்கவும்.",
      calendarBtn: "காலண்டரில் சேர் (.ics)",
      calendarExported: "காலண்டர் கோப்பு பதிவிறக்கப்பட்டது — தினசரி அலாரங்களைச் சேர்க்க அதைத் திறக்கவும்.",
    },
    reminderDialog: {
      testEyebrow: "சோதனை",
      eyebrow: "நினைவூட்டல்",
      titlePrefix: "மருந்து நேரம்",
      countLine: "{count} மருந்துகள் எடுக்க வேண்டும்",
      allDone: "நன்று! அனைத்தையும் எடுத்துவிட்டீர்கள்.",
      listenAgain: "மீண்டும் கேள்",
      snooze: "{minutes} நிமிடம் பிறகு",
      close: "மூடு",
      notificationTitle: "மருந்து நேரம் · {slot}",
      tapToHear: "மருந்து வழிமுறைகளைக் கேட்க தட்டவும்",
    },
    review: {
      bannerTitle: "மருந்தின் பெயரை மருந்தாளர் அல்லது மருத்துவரிடம் சரிபார்க்கவும்",
      bannerSub: "மருந்தின் பெயரையும் அளவையும் மருந்தாளர் அல்லது மருத்துவருடன் உறுதிப்படுத்தவும்.",
      bannerSubPaused: "நீங்கள் உறுதிப்படுத்தும் வரை குரல் இயக்கம் நிறுத்தப்பட்டுள்ளது.",
      confirm: "நான் சரிபார்த்தேன்",
      rescan: "மீண்டும் ஸ்கேன்",
      confirmedNote: "லேபிள் உறுதிப்படுத்தப்பட்டது",
      playVoicePaused: "குரலில் கேள் (நிறுத்தப்பட்டது)",
      playVoicePausedSub: "நிறுத்தப்பட்டது — மேலே உள்ள லேபிளை உறுதிப்படுத்தவும் அல்லது மீண்டும் ஸ்கேன் செய்யவும்",
      dosageSavedLocal: "அளவு உரை இந்தச் சாதனத்தில் சேமிக்கப்பட்டது.",
      dosageSavedSession: "அளவு உரை இந்த அமர்வில் உறுதிப்படுத்தப்பட்டது.",
      confirmedFeedback: "உறுதிப்படுத்தப்பட்டது — இப்போது குரலில் கேள் பொத்தானை அழுத்தலாம்.",
      sampleLoadError: "மாதிரி மருந்துப் பையை ஏற்ற முடியவில்லை.",
      viewScannedPhoto: "ஸ்கேன் செய்த லேபிள் புகைப்படத்தைப் பார்",
      scannedPhotoAlt: "ஸ்கேன் செய்த லேபிள் புகைப்படம்",
    },
    slots: { morning: "காலை", afternoon: "மதியம்", night: "இரவு", as_needed: "தேவைப்படும்போது" },
    meals: { before_meal: "உணவுக்கு முன்", after_meal: "உணவுக்குப் பின்", anytime: "எப்போதும்" },
    tour: {
      stepLabel: "வழிகாட்டி",
      skip: "தவிர்",
      next: "அடுத்து",
      done: "தொடங்கு",
      scan: [
        {
          title: "மருந்துப் பையை ஸ்கேன் செய்",
          body: "மருந்துப் பையைப் படம் எடுக்க இங்கே தட்டவும். SuaraUbat 4 மொழிகளில் படித்து வாசிக்கும்.",
        },
        {
          title: "மாதிரி பையை முயற்சிக்கவும்",
          body: "மருந்துப் பை இல்லையா? எங்கள் மாதிரி மருந்துப் பையை ஒரே தட்டலில் சோதிக்கவும்.",
        },
        {
          title: "என் மருந்துகள் & அலாரம்",
          body: "காலை, மதியம், இரவு அட்டவணையைப் பார்த்து, எடுத்துக்கொண்டேன் எனப் பதிவு செய்து அலாரம் அமைக்கவும்.",
        },
      ],
      today: [
        {
          title: "குரல் அலாரம் நேரங்கள்",
          body: "காலை, மதியம் மற்றும் இரவு நினைவூட்டல்களை அமைத்து ஒலியைச் சோதிக்க இங்கே தட்டவும்.",
        },
        {
          title: "எடுத்துக்கொண்டேன் பதிவு",
          body: "மருந்து எடுத்த பிறகு இந்தப் பெரிய பொத்தானைத் தட்டவும்.",
        },
        {
          title: "மருந்து & மாத்திரை படம் சேர்",
          body: "மருந்தைச் சேர்க்கவும், மாத்திரை அல்லது அட்டையின் படத்தை இணைக்கவும்.",
        },
        {
          title: "மாதிரி அட்டவணையை ஏற்று",
          body: "உடனே பார்க்க வேண்டுமா? 3 மாதிரி மருந்துகளை ஒரே தட்டலில் ஏற்றவும்.",
        },
      ],
    },
  },
};

type UiLanguageContextValue = {
  lang: UiLanguage;
  setLang: (next: UiLanguage) => void;
  t: UiCopy;
};

const UiLanguageContext = createContext<UiLanguageContextValue>({
  lang: "en",
  setLang: () => {},
  t: dictionary.en,
});

export function UiLanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UiLanguage>("en");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(UI_LANG_KEY);
      if (stored === "en" || stored === "ms" || stored === "zh" || stored === "ta") {
        setLangState(stored);
      }
    } catch {
      // Ignore storage errors.
    }
    // Refresh the push snapshot (today date + sliding TTL) once on mount.
    schedulePushSync();
  }, []);

  const setLang = useCallback((next: UiLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(UI_LANG_KEY, next);
    } catch {
      // Ignore storage errors.
    }
    // Keep future lock-screen notifications in the newly chosen language.
    schedulePushSync();
  }, []);

  return (
    <UiLanguageContext.Provider value={{ lang, setLang, t: dictionary[lang] }}>
      {children}
    </UiLanguageContext.Provider>
  );
}

export function useUiLanguage(): UiLanguageContextValue {
  return useContext(UiLanguageContext);
}
