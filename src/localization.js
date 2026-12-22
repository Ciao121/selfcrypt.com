const LANGUAGE_STORAGE_KEY = "selfcrypt-language";

const messages = {
  en: {
    pageTitle: "selfcrypt.com — Secure storage, under your control",
    metaDescription: "Free, anonymous cloud storage with client-side encryption, a user-held vault, and direct S3 transfers.",
    brandName: "selfcrypt",
    brandDomain: ".com",
    brandHome: "selfcrypt.com home",
    footerCopyright: "© 2026 Ivan Maria Spadacenta",
    creationSteps: "Vault creation steps",
    openSteps: "Open vault steps",
    language: "Language",
    englishLanguage: "English",
    italianLanguage: "Italiano",
    theme: "Theme",
    themeSwitch: "Toggle light theme",
    privateByDesign: "SECURE BY DESIGN",
    heroEyebrow: "YOUR FILES. YOUR STORAGE. YOUR CONTROL.",
    heroLineOne: "Security starts",
    heroLineTwo: "with",
    heroVault: "your vault.",
    heroDescription: "Free to use, with no account or sign-up. Your vault stays with you, and your browser connects directly to the S3 storage you choose.",
    trustNote: "Designed for client-side encryption and storage you choose. True Zero Knowledge.",
    secureWorkspace: "SECURE WORKSPACE",
    ready: "READY",
    chooseStartingPoint: "Choose your starting point",
    vaultDescription: "Your vault is the key to your secure workspace.",
    createVault: "Create a new vault",
    createVaultDescription: "Start with a new secure archive",
    openVault: "Open an existing vault",
    openVaultDescription: "Select a vault file from this device",
    openDialogTitle: "Open an existing vault",
    openDialogDescription: "Choose a vault file from this device, then enter its master password.",
    openStepFile: "Vault file",
    openFileButton: "Open file",
    openPasswordHint: "Your password is processed only in this browser.",
    openVaultSubmit: "Open vault",
    openWithRecovery: "Open with recovery key file",
    passwordIncorrect: "The master password is incorrect.",
    recoveryUnlockFailed: "The recovery key does not unlock this vault.",
    openingVault: "Unlocking the vault…",
    selectVaultFile: "Choose a vault file first.",
    openFailure: "The vault file could not be read. Choose it again and retry.",
    vaultWorkspaceLabel: "SECURE WORKSPACE",
    vaultUnlocked: "UNLOCKED",
    vaultOpenedMessage: "This vault is unlocked in this browser session.",
    vaultContents: "Vault contents",
    vaultContentsNext: "Your vault is open. Its file view will appear here.",
    sectionEyebrow: "BUILT AROUND YOUR CONTROL",
    sectionHeading: "Security belongs in the design.",
    featureFreeTitle: "Free to use",
    featureFreeText: "Selfcrypt has no subscription or service fee. Your S3 provider may charge for storage or data transfer.",
    featureAnonymousTitle: "Anonymous use",
    featureAnonymousText: "Use is anonymous: no account, sign-up, or email is required. Selfcrypt does not create user accounts.",
    featureZeroTitle: "Fully zero-knowledge",
    featureZeroText: "The service has no access to vault passwords, plaintext files, or decryption keys, and cannot decrypt your archive.",
    featureBrowserTitle: "Encrypted in your browser",
    featureBrowserText: "Files are encrypted on your device before upload. The browser handles the plaintext and encryption keys.",
    featureControlTitle: "Your data stays under your control",
    featureControlText: "Vault settings, S3 credentials, and archive metadata stay in the encrypted .vault file you hold. Selfcrypt keeps no account or server-side vault copy.",
    featureStorageTitle: "Your S3 storage",
    featureStorageText: "Encrypted file objects live in the S3-compatible storage account you choose and control.",
    featureTransferTitle: "Direct browser-to-S3 transfer",
    featureTransferText: "Uploads and downloads go from your browser straight to your S3 endpoint. File traffic does not pass through Selfcrypt servers.",
    featureCryptoTitle: "Modern, versioned cryptography",
    featureCryptoText: "The system automatically uses the latest defined profile for new files. When safer systems become available, existing files can be re-encrypted to the newer version.",
    featureAssetsTitle: "No third-party asset calls",
    featureAssetsText: "The app's scripts, styles, and interface assets are served by selfcrypt.com, not loaded from external CDNs.",
    assuranceLabel: "Security approach",
    assuranceLead: "You should not have to rely only on our word.",
    assuranceText: "The source code is public and open to inspection.",
    sourceLink: "Inspect the source on GitHub ↗",
    currentCryptography: "CURRENT CRYPTOGRAPHY",
    footerTagline: "SECURE STORAGE, UNDER YOUR CONTROL",
    stepName: "Name",
    stepPassword: "Master password",
    stepDownload: "Download",
    stepRecovery: "Recovery key",
    stepVaultFile: "Vault file",
    next: "Next",
    back: "Back",
    passwordLengthRule: "At least 16 characters",
    passwordByteRule: "No more than 1,024 UTF-8 bytes",
    passwordMatchRule: "Both entries match",
    masterPasswordWarning: "Your master password unlocks this vault. The recovery key is an emergency alternative. If you lose both, the data cannot be recovered.",
    downloadWarningTitle: "Keep your vault file safe",
    downloadWarning: "If you lose the .vault file, you lose access to everything in it. The recovery key does not replace this file.",
    downloadFileLabel: "Vault file:",
    recoveryRequired: "Download and save the recovery key above before creating your vault file.",
    recoveryWarningTitle: "Keep your recovery key safe",
    recoveryWarning: "The recovery key is for emergencies and can unlock this vault instead of your master password. Store it in a safe place separate from the vault. It can be downloaded once only and cannot be downloaded again. If you cancel or lose its download, close this dialog and start a new vault.",
    recoveryFileLabel: "Recovery key file:",
    downloadRecoveryKey: "Download recovery key",
    recoveryDownloadStarted: "Recovery key download started",
    recoverySavedAcknowledgement: "I saved the recovery key file and understand it cannot be downloaded again.",
    recoveryNextNote: "After the recovery key download starts, confirm above that you saved it to continue to the vault file.",
    successAcknowledgement: "I understand that I need the .vault file and either my master password or recovery key to access this vault.",
    close: "Close",
    createDialogTitle: "Create a new vault",
    createDialogDescription: "Create a private vault in four steps.",
    vaultName: "Vault name",
    masterPassword: "Master password",
    masterPasswordHint: "Use at least 16 characters. The password is never sent to a server.",
    confirmPassword: "Confirm master password",
    cryptoProfile: "Cryptography profile",
    automaticProfile: "Selected automatically by the system",
    cancel: "Cancel",
    createAndDownload: "Create and download vault",
    nameEmpty: "Enter a vault name.",
    nameInvalid: "Use a name of up to 100 characters without reserved names or characters that are invalid in file names.",
    passwordShort: "The master password must contain at least 16 characters.",
    passwordLong: "The master password is too long.",
    passwordMismatch: "The master passwords do not match.",
    vaultInvalid: "This file is not a supported Selfcrypt vault or its contents are damaged.",
    vaultUnlockFailed: "The password or recovery key is incorrect, or the vault is damaged.",
    recoveryKeyInvalid: "This is not a valid Selfcrypt recovery key file.",
    createOperation: "Vault creation",
    createSuccess: "The vault download was started. Make sure both the vault and recovery key files have finished downloading before closing this window. The browser does not tell Selfcrypt when a download is complete.",
    createFailure: "The vault could not be created. Check available memory and try again.",
    futureTranslationFallback: "English fallback",
    defaultOperation: "A vault operation",
    operationProgressSingular: "{operation} is in progress. Do not close this page.",
    operationProgressPlural: "{count} operations are in progress. Do not close this page.",
    operationSuccess: "Vault updated. You can close this page or continue with other operations.",
    operationFailure: "An operation failed. Check its status before closing this page.",
  },
  it: {
    pageTitle: "selfcrypt.com — Archiviazione sicura, sotto il tuo controllo",
    metaDescription: "Archiviazione cloud gratuita e anonima, con cifratura nel browser, un vault in tuo possesso e trasferimenti diretti verso S3.",
    brandName: "selfcrypt",
    brandDomain: ".com",
    brandHome: "home di selfcrypt.com",
    footerCopyright: "© 2026 Ivan Maria Spadacenta",
    creationSteps: "Passaggi di creazione del vault",
    openSteps: "Passaggi per aprire il vault",
    language: "Lingua",
    englishLanguage: "English",
    italianLanguage: "Italiano",
    theme: "Tema",
    themeSwitch: "Attiva il tema chiaro",
    privateByDesign: "PROGETTATO PER LA SICUREZZA",
    heroEyebrow: "I TUOI FILE. IL TUO STORAGE. IL TUO CONTROLLO.",
    heroLineOne: "La sicurezza inizia",
    heroLineTwo: "con",
    heroVault: "il tuo vault.",
    heroDescription: "Gratis, senza account né registrazione. Il vault resta con te e il browser si collega direttamente allo storage S3 che scegli.",
    trustNote: "Progettato per cifrare nel browser e usare lo storage che scegli. Zero knowledge reale.",
    secureWorkspace: "SPAZIO DI LAVORO SICURO",
    ready: "PRONTO",
    chooseStartingPoint: "Scegli da dove iniziare",
    vaultDescription: "Il vault è la chiave del tuo spazio sicuro.",
    createVault: "Crea un nuovo vault",
    createVaultDescription: "Inizia con un nuovo archivio sicuro",
    openVault: "Apri un vault esistente",
    openVaultDescription: "Seleziona un file vault da questo dispositivo",
    openDialogTitle: "Apri un vault esistente",
    openDialogDescription: "Scegli un file vault da questo dispositivo, poi inserisci la master password.",
    openStepFile: "File vault",
    openFileButton: "Apri file",
    openPasswordHint: "La password viene elaborata solo in questo browser.",
    openVaultSubmit: "Apri vault",
    openWithRecovery: "Apri con il file della chiave di recupero",
    passwordIncorrect: "La master password non è corretta.",
    recoveryUnlockFailed: "La chiave di recupero non sblocca questo vault.",
    openingVault: "Sblocco del vault in corso…",
    selectVaultFile: "Seleziona prima un file vault.",
    openFailure: "Non è stato possibile leggere il file vault. Selezionalo di nuovo e riprova.",
    vaultWorkspaceLabel: "SPAZIO DI LAVORO SICURO",
    vaultUnlocked: "SBLOCCATO",
    vaultOpenedMessage: "Questo vault è sbloccato in questa sessione del browser.",
    vaultContents: "Contenuto del vault",
    vaultContentsNext: "Il vault è aperto. La visualizzazione dei file comparirà qui.",
    sectionEyebrow: "PROGETTATO PER IL TUO CONTROLLO",
    sectionHeading: "La sicurezza fa parte del progetto.",
    featureFreeTitle: "Gratis da usare",
    featureFreeText: "Selfcrypt non ha abbonamenti o costi di servizio. Il provider S3 può addebitare spazio e trasferimento dati.",
    featureAnonymousTitle: "Uso anonimo",
    featureAnonymousText: "L'uso è anonimo: non servono account, registrazione o email. Selfcrypt non crea account utente.",
    featureZeroTitle: "Zero knowledge completo",
    featureZeroText: "Il servizio non accede alle password del vault, ai file in chiaro o alle chiavi di decifratura e non può decifrare il tuo archivio.",
    featureBrowserTitle: "Cifrato nel browser",
    featureBrowserText: "I file vengono cifrati sul tuo dispositivo prima del caricamento. Il browser gestisce i dati in chiaro e le chiavi.",
    featureControlTitle: "I tuoi dati restano sotto il tuo controllo",
    featureControlText: "Impostazioni del vault, credenziali S3 e metadati restano nel file .vault cifrato che possiedi. Selfcrypt non conserva account o copie del vault sui propri server.",
    featureStorageTitle: "Il tuo storage S3",
    featureStorageText: "Gli oggetti cifrati risiedono nell'account di storage compatibile S3 che scegli e controlli.",
    featureTransferTitle: "Trasferimento diretto browser-S3",
    featureTransferText: "Caricamenti e download viaggiano dal browser direttamente al tuo endpoint S3. I file non transitano dai server Selfcrypt.",
    featureCryptoTitle: "Crittografia moderna e versionata",
    featureCryptoText: "Il sistema usa automaticamente il profilo definito più recente per i nuovi file. Quando saranno disponibili sistemi più sicuri, i file esistenti potranno essere ricifrati.",
    featureAssetsTitle: "Nessuna risorsa da terze parti",
    featureAssetsText: "Script, stili e risorse dell'interfaccia sono serviti da selfcrypt.com, non caricati da CDN esterne.",
    assuranceLabel: "Approccio alla sicurezza",
    assuranceLead: "Non dovresti doverti fidare solo delle nostre parole.",
    assuranceText: "Il codice sorgente è pubblico e verificabile.",
    sourceLink: "Esamina il codice su GitHub ↗",
    currentCryptography: "CRITTOGRAFIA CORRENTE",
    footerTagline: "ARCHIVIAZIONE SICURA, SOTTO IL TUO CONTROLLO",
    stepName: "Nome",
    stepPassword: "Master password",
    stepDownload: "Download",
    stepRecovery: "Chiave di recupero",
    stepVaultFile: "File vault",
    next: "Avanti",
    back: "Indietro",
    passwordLengthRule: "Almeno 16 caratteri",
    passwordByteRule: "Non oltre 1.024 byte UTF-8",
    passwordMatchRule: "Le due password coincidono",
    masterPasswordWarning: "La master password sblocca questo vault. La chiave di recupero è un'alternativa per le emergenze. Se perdi entrambe, i dati non possono essere recuperati.",
    downloadWarningTitle: "Conserva con cura il file vault",
    downloadWarning: "Se perdi il file .vault, perdi l'accesso a tutto ciò che contiene. La chiave di recupero non sostituisce questo file.",
    downloadFileLabel: "File vault:",
    recoveryRequired: "Scarica e salva la chiave di recupero qui sopra prima di creare il file vault.",
    recoveryWarningTitle: "Conserva con cura la chiave di recupero",
    recoveryWarning: "La chiave di recupero serve per le emergenze e può sbloccare questo vault al posto della master password. Conservala in un luogo sicuro, separato dal vault. Può essere scaricata una sola volta e non sarà possibile scaricarla di nuovo. Se annulli o perdi il download, chiudi questa finestra e crea un nuovo vault.",
    recoveryFileLabel: "File della chiave di recupero:",
    downloadRecoveryKey: "Scarica la chiave di recupero",
    recoveryDownloadStarted: "Download della chiave di recupero avviato",
    recoverySavedAcknowledgement: "Ho salvato il file della chiave di recupero e ho capito che non sarà possibile scaricarlo di nuovo.",
    recoveryNextNote: "Dopo l’avvio del download della chiave di recupero, conferma qui sopra di averla salvata per continuare al file vault.",
    successAcknowledgement: "Ho capito che per accedere al vault mi servono il file .vault e la master password oppure la chiave di recupero.",
    close: "Chiudi",
    createDialogTitle: "Crea un nuovo vault",
    createDialogDescription: "Crea un vault sicuro in quattro passaggi.",
    vaultName: "Nome del vault",
    masterPassword: "Master password",
    masterPasswordHint: "Usa almeno 16 caratteri. La password non viene mai inviata a un server.",
    confirmPassword: "Conferma la master password",
    cryptoProfile: "Profilo crittografico",
    automaticProfile: "Scelto automaticamente dal sistema",
    cancel: "Annulla",
    createAndDownload: "Crea e scarica il vault",
    nameEmpty: "Inserisci il nome del vault.",
    nameInvalid: "Usa un nome di massimo 100 caratteri, senza nomi riservati o caratteri non validi nei nomi dei file.",
    passwordShort: "La master password deve contenere almeno 16 caratteri.",
    passwordLong: "La master password è troppo lunga.",
    passwordMismatch: "Le master password non coincidono.",
    vaultInvalid: "Il file non è un vault Selfcrypt supportato oppure è danneggiato.",
    vaultUnlockFailed: "La password o la chiave di recupero non è corretta, oppure il vault è danneggiato.",
    recoveryKeyInvalid: "Questo non è un file valido di chiave di recupero Selfcrypt.",
    createOperation: "Creazione del vault",
    createSuccess: "Il download del vault è stato avviato. Prima di chiudere la finestra, verifica che siano terminati i download del vault e della chiave di recupero. Il browser non comunica a Selfcrypt quando un download è completato.",
    createFailure: "Non è stato possibile creare il vault. Controlla la memoria disponibile e riprova.",
    defaultOperation: "Operazione del vault",
    operationProgressSingular: "{operation} in corso. Non chiudere questa pagina.",
    operationProgressPlural: "{count} operazioni in corso. Non chiudere questa pagina.",
    operationSuccess: "Vault aggiornato. Puoi chiudere la pagina o continuare con altre operazioni.",
    operationFailure: "Un'operazione non è riuscita. Controllane lo stato prima di chiudere la pagina.",
  },
};

export function initializeLocalization(languageControl, root, storage, documentObject, browserLanguage = "en") {
  const browserLanguageCode = String(browserLanguage ?? "").toLowerCase().split("-")[0];
  let language = Object.hasOwn(messages, browserLanguageCode) ? browserLanguageCode : "en";
  try {
    const savedLanguage = storage.getItem(LANGUAGE_STORAGE_KEY);
    if (Object.hasOwn(messages, savedLanguage)) {
      language = savedLanguage;
    }
  } catch {
    // Keep the browser language when local storage is unavailable.
  }

  const translate = (key) => messages[language][key] ?? messages.en[key] ?? key;

  function apply(nextLanguage) {
    language = nextLanguage;
    root.lang = language;
    for (const button of languageControl.querySelectorAll("[data-language]")) {
      button.setAttribute("aria-pressed", String(button.dataset.language === language));
    }
    documentObject.title = translate("pageTitle");
    for (const element of documentObject.querySelectorAll("[data-i18n-content]")) {
      element.setAttribute("content", translate(element.dataset.i18nContent));
    }
    for (const element of documentObject.querySelectorAll("[data-i18n]")) {
      const value = translate(element.dataset.i18n);
      if (value !== element.dataset.i18n) {
        element.textContent = value;
      }
    }
    for (const element of documentObject.querySelectorAll("[data-i18n-aria-label]")) {
      element.setAttribute("aria-label", translate(element.dataset.i18nAriaLabel));
    }
    for (const element of documentObject.querySelectorAll("[data-i18n-placeholder]")) {
      element.setAttribute("placeholder", translate(element.dataset.i18nPlaceholder));
    }
    for (const element of documentObject.querySelectorAll("[data-i18n-title]")) {
      element.setAttribute("title", translate(element.dataset.i18nTitle));
    }
    root.dataset.localeReady = "true";
  }

  apply(language);
  for (const button of languageControl.querySelectorAll("[data-language]")) {
    button.addEventListener("click", (event) => {
    const nextLanguage = event.currentTarget.dataset.language;
    if (!Object.hasOwn(messages, nextLanguage)) {
      return;
    }
    apply(nextLanguage);
      try {
        storage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
      } catch {
        // The selected language still applies for this page session.
      }
      languageControl.open = false;
    });
  }

  return { translate, get language() { return language; } };
}
