import type {
  AutoSosCallStatus,
  AutoSosDetectionType,
  AutoSosSensitivity,
  CallAttemptStatus,
  SafetyPlaceCategory,
  SensorMonitorStatus,
  SosCallTarget,
  TransportMode,
} from "../types/suraksh";

export type LanguageCode = "en" | "hi" | "kn" | "ta" | "te" | "mr";

export interface LanguageMeta {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  shortCode: string;
  locale: string;
}

export const LANGUAGES: LanguageMeta[] = [
  { code: "en", nativeName: "English", englishName: "English", shortCode: "EN", locale: "en-IN" },
  { code: "hi", nativeName: "हिन्दी", englishName: "Hindi", shortCode: "हि", locale: "hi-IN" },
  { code: "kn", nativeName: "ಕನ್ನಡ", englishName: "Kannada", shortCode: "ಕ", locale: "kn-IN" },
  { code: "ta", nativeName: "தமிழ்", englishName: "Tamil", shortCode: "த", locale: "ta-IN" },
  { code: "te", nativeName: "తెలుగు", englishName: "Telugu", shortCode: "తె", locale: "te-IN" },
  { code: "mr", nativeName: "मराठी", englishName: "Marathi", shortCode: "म", locale: "mr-IN" },
];

export interface Translations {
  common: {
    brand: string;
    loading: string;
    cancel: string;
    save: string;
    close: string;
    open: string;
    copyLink: string;
    active: string;
    resolved: string;
    stopped: string;
    unavailable: string;
    none: string;
    dismissMessage: string;
    language: string;
    selectLanguage: string;
    chooseLanguageHint: string;
    footerTagline: string;
    footerHelplines: string;
    enableGps: string;
    refreshGps: string;
    locating: string;
    signInWithGoogle: string;
    signingIn: string;
    signOut: string;
    testMode: string;
    settings: string;
  };
  nav: {
    home: string;
    contacts: string;
    journey: string;
    map: string;
    profile: string;
    mapShort: string;
    stopSiren: string;
    triggerSos: string;
    primaryNavLabel: string;
    mobileNavLabel: string;
  };
  enums: {
    transport: Record<TransportMode, string>;
    placeCategory: Record<SafetyPlaceCategory, string>;
    sosTarget: Record<SosCallTarget, string>;
    detectionType: Record<AutoSosDetectionType, string>;
    callStatus: Record<AutoSosCallStatus, string>;
    attemptStatus: Record<CallAttemptStatus, string>;
    sensorStatus: Record<SensorMonitorStatus, string>;
    sensitivity: Record<AutoSosSensitivity, string>;
  };
  helplines: Record<string, { title: string; subtitle: string }>;
  home: {
    greetingNamed: (name: string) => string;
    greetingDefault: string;
    subtitleReady: string;
    subtitleSetup: string;
    locationFallback: string;
    localModeBanner: string;
    autoSosBadge: string;
    modeTest: string;
    modeImmediate: string;
    modeCountdown: string;
    smartJourneyActive: (origin: string, dest: string) => string;
    etaCountdown: string;
    vehicleLabel: (plate: string) => string;
    monitorTrip: string;
    heroEyebrow: string;
    trustedContacts: string;
    addEmergencyContacts: string;
    savedCount: (count: number) => string;
    smartJourney: string;
    tripTrackerRunning: string;
    timerAndPlateScan: string;
    oneTapSosTitle: string;
    oneTapSosDesc: (target: string) => string;
    changeSosTarget: string;
    locationSharing: string;
    sharingActiveCount: (count: number) => string;
    sharingActiveNoContacts: string;
    sharingGpsReady: string;
    sharingEnableHint: string;
    toggleLocationSharingAria: string;
    openSafetyMapCta: string;
    helplinesTitle: string;
    helplinesSubtitle: string;
  };
  safety: {
    testAlertActive: string;
    sosActive: string;
    triggeredAt: (time: string) => string;
    testOnlyNote: string;
    endSosButton: string;
    locationLabel: string;
    updatedAt: (time: string) => string;
    callStatusLabel: string;
    answeredBy: (name: string) => string;
    acknowledgedBy: (name: string) => string;
    awaitingAck: string;
    sendEmergencySms: string;
    callTarget: (target: string) => string;
    shareGpsPin: string;
    copyLiveLink: string;
    sosAriaLabel: (target: string) => string;
    callingTarget: (target: string) => string;
    sirenActiveTitle: string;
    sirenIdleTitle: string;
    sirenActiveDesc: string;
    sirenIdleDesc: string;
    stopSirenBtn: string;
    startSirenBtn: string;
  };
  contacts: {
    title: string;
    emptySubtitle: string;
    summaryCount: (total: number, autoShare: number) => string;
    addContact: string;
    noContactsTitle: string;
    noContactsDesc: string;
    addFirstContact: string;
    primaryBadge: string;
    includeInSos: string;
    callBtn: string;
    checkInBtn: string;
    editModalTitle: string;
    addModalTitle: string;
    fullName: string;
    fullNamePlaceholder: string;
    relationship: string;
    relationshipPlaceholder: string;
    mobileNumber: string;
    setAsPrimary: string;
    saveContact: string;
  };
  journey: {
    title: string;
    subtitle: string;
    activeLabel: (mode: string) => string;
    remaining: string;
    startedAt: (time: string) => string;
    lastCheckIn: (time: string) => string;
    everyMinutes: (mins: number) => string;
    platePrefix: (plate: string) => string;
    imSafe: string;
    shareTrip: string;
    endTrip: string;
    startCommuteTitle: string;
    startCommuteSubtitle: string;
    originLabel: string;
    originPlaceholder: string;
    destinationLabel: string;
    destinationPlaceholder: string;
    transportModeLabel: string;
    vehicleNumberLabel: string;
    vehicleNumberPlaceholder: string;
    tripDurationLabel: string;
    checkInReminderLabel: string;
    startJourneyBtn: string;
    completedTripsTitle: string;
    completedTripsEmpty: string;
    minutesShort: (mins: number) => string;
    scannerTitle: string;
    scannerSubtitle: string;
    takePhotoBtn: string;
    uploadPhotoBtn: string;
    capturedAt: (time: string) => string;
    detectedPlateLabel: string;
    sharePhotoBtn: string;
    useInTripBtn: string;
    recentCapturesTitle: string;
    plateNotSet: string;
  };
  map: {
    title: string;
    subtitle: string;
    sharingOn: string;
    sharingPaused: string;
    savePlaceBtn: string;
    currentGpsTitle: string;
    coordinatesLabel: (lat: string, lng: string) => string;
    enableGpsDesc: string;
    openInMaps: string;
    shareLivePin: string;
    nearbyTitle: string;
    nearbySubtitle: string;
    essentials: {
      police: string;
      hospital: string;
      pharmacy: string;
      transit: string;
    };
    savedPlacesTitle: string;
    noPlacesTitle: string;
    noPlacesDesc: string;
    saveSafetyPlaceBtn: string;
    viewMap: string;
    tripHere: string;
    modalTitle: string;
    placeNameLabel: string;
    placeNamePlaceholder: string;
    categoryLabel: string;
    landmarkLabel: string;
    landmarkPlaceholder: string;
    attachGpsLabel: string;
  };
  profile: {
    title: string;
    subtitle: string;
    cloudSyncActive: (email: string) => string;
    cloudBackupTitle: string;
    cloudReadyDesc: string;
    cloudConnectingDesc: string;
    cloudSignedOutDesc: string;
    setUpProfileTitle: string;
    yourProfileFallback: string;
    addPhoneHint: string;
    editProfileBtn: string;
    bloodGroupLabel: string;
    medicalNoteLabel: string;
    sosTargetTitle: string;
    sosTargetCurrent: string;
    chooseContactLabel: string;
    addContactFirstWarning: string;
    darkModeTitle: string;
    darkModeSubtitle: string;
    hapticTitle: string;
    hapticSubtitle: string;
    silentSosTitle: string;
    silentSosSubtitle: string;
    autoShareTitle: string;
    autoShareSubtitle: string;
    nightReminderTitle: string;
    nightReminderSubtitle: string;
    eventHistoryTitle: string;
    eventHistoryEmpty: string;
    testTag: string;
    confidenceTag: (score: number) => string;
    callPrefix: string;
    answeredPrefix: string;
    ackPrefix: string;
    confirmedBy: (name: string) => string;
    locationSharingPrefix: string;
    updatedParen: (time: string) => string;
    locationPrefix: string;
    smsSent: string;
    acknowledgedTag: string;
    clearAllBtn: string;
    editModalTitle: string;
    fullNameLabel: string;
    mobileLabel: string;
    neighborhoodLabel: string;
    cityLabel: string;
    medicalInputLabel: string;
    saveProfileBtn: string;
    clearModalTitle: string;
    clearModalDesc: string;
    clearConfirmBtn: string;
  };
  autoSos: {
    title: string;
    subtitle: string;
    enableTitle: string;
    dropDisclaimer: string;
    aiCallingTitle: string;
    aiCallingSignInHint: string;
    aiCallingReady: (provider: string) => string;
    aiCallingMissing: (provider: string, vars: string) => string;
    aiCallingChecking: string;
    immediateModeTitle: string;
    immediateModeOn: string;
    immediateModeOff: (secs: number) => string;
    sendSmsTitle: string;
    sendSmsDltHint: string;
    sendSmsReadyHint: string;
    keepAwakeTitle: string;
    keepAwakeSubtitle: string;
    testModeTitle: string;
    testModeSubtitle: string;
    sensitivityLabel: string;
    countdownLabel: string;
    priorityLabel: string;
    escalateHint: string;
    noContactsYet: string;
    addInContacts: string;
    testFlowBtn: string;
    previewAssistantBtn: string;
    noCallDisclaimer: string;
    webSensorLimitation: string;
    indiaProviderNotes: (provider: string) => string;
  };
  countdownModal: {
    testHeading: string;
    liveHeading: string;
    testDetail: string;
    liveAiDetail: string;
    liveNoAiDetail: string;
    secondsLeft: string;
    metricsLine: (g: string, deg: number, score: number) => string;
    cancelSafeBtn: string;
    completeTestBtn: string;
    activateNowBtn: string;
  };
  aiPreview: {
    title: string;
    subtitle: string;
    acknowledgedPrefix: string;
    assistantSpeaker: string;
    generating: string;
    inputPlaceholder: string;
    quickPrompts: {
      whatHappened: string;
      whereAreThey: string;
      areTheyInjured: string;
      press1: string;
    };
  };
  login: {
    tagline: string;
    heroTitle: string;
    heroDesc: string;
    feature1Title: string;
    feature1Desc: string;
    feature2Title: string;
    feature2Desc: string;
    feature3Title: string;
    feature3Desc: string;
    vaultBadge: string;
    title: string;
    desc: string;
    continueGoogle: string;
    signingInGoogle: string;
    continueLocal: string;
    emergencyHeading: string;
  };
  liveLocation: {
    subtitle: string;
    loading: string;
    linkUnavailable: string;
    linkInvalidFallback: string;
    dialDirectAdvice: string;
    testAlertBanner: string;
    alertActive: (name: string) => string;
    alertResolved: (name: string) => string;
    triggeredPrefix: string;
    resolvedPrefix: string;
    lastUpdatedPrefix: string;
    autoUpdates: string;
    openInMaps: string;
    callUser: (name: string) => string;
    ackTitle: string;
    ackConfirmedBy: (name: string) => string;
    ackHint: string;
    ackNamePlaceholder: string;
    ackNotePlaceholder: string;
    confirming: string;
    confirmBtn: string;
    emergencyDisclaimer: (name: string) => string;
  };
  pwa: {
    iosTitle: string;
    iosStep1: string;
    iosStep2: string;
    iosStep3: string;
    gotIt: string;
    installBannerTitle: string;
    installBannerDesc: string;
    installBtn: string;
    installIphoneBtn: string;
    installedCardTitle: string;
    installCardTitle: string;
    installedCardDesc: string;
    installableCardDesc: string;
    iosCardDesc: string;
    iframeCardDesc: string;
    browserCardDesc: string;
    howToInstallBtn: string;
    offlineBanner: string;
  };
  messages: {
    dialingHelpline: (num: string) => string;
    locationCopied: string;
    locationShareFailed: string;
    liveLinkCopied: string;
    liveLinkCopyFailed: string;
    tripCopied: string;
    plateCopied: string;
    sosSmsBody: (name: string, place: string, pinUrl: string | null) => string;
    checkInSmsBody: (name: string, trip?: string, place?: string, pinUrl?: string | null) => string;
  };
}
