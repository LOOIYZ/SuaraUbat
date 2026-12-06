import {
  isObject,
  normalizeCheckboxStates,
  normalizeConfidence,
  normalizeDrugClass,
  normalizePass1Extraction,
  normalizeScanResult,
  verificationStatuses,
  type CourseCompletion,
  type DrugClass,
  type Pass1Extraction,
  type ScanResult,
  type VerificationStatus,
} from "./scan-result";

export type DrugDictionaryEntry = {
  canonicalName: string;
  aliases: string[];
  drugClass: DrugClass;
  validStrengths: string[];
  typicalFunctionMs: string;
};

export type ValidationFlagCode =
  | "unknown_drug_name"
  | "invalid_strength"
  | "suspected_decimal_drop"
  | "non_antibiotic_finish_course"
  | "indication_drug_mismatch"
  | "unchecked_warning_included"
  | "low_extraction_confidence";

export type ValidationFlag = {
  code: ValidationFlagCode;
  severity: "critical" | "warning";
  message: string;
};

export type DrugCandidateMatch = {
  canonicalName: string;
  drugClass: DrugClass;
  validStrengths: string[];
  suggestedStrength: string | null;
  suggestedFullName: string;
  nameSimilarity: number;
  similarityScore: number;
  matchesIndication: boolean;
  decimalDropDetected: boolean;
  typicalFunctionMs: string;
};

export type ValidationReport = {
  isValid: boolean;
  hasCriticalFlags: boolean;
  matchedDrug: DrugDictionaryEntry | null;
  extractedStrengthRaw: string | null;
  strengthValid: boolean;
  effectiveDrugClass: DrugClass;
  inferredIndicationClasses: DrugClass[];
  flags: ValidationFlag[];
  candidateMatches: DrugCandidateMatch[];
  shouldRunFactCheck: boolean;
};

export const MALAYSIAN_DRUG_DICTIONARY: readonly DrugDictionaryEntry[] = [
  // --- NSAIDs ---
  {
    canonicalName: "Meloxicam",
    aliases: ["mobic", "movalis", "melox", "moxicam", "meloxicamum"],
    drugClass: "nsaid",
    validStrengths: ["7.5 mg", "15 mg"],
    typicalFunctionMs: "Ubat tahan sakit dan surut radang sendi atau otot",
  },
  {
    canonicalName: "Mefenamic Acid",
    aliases: ["ponstan", "ponalon", "mefenamic", "acidum mefenamicum"],
    drugClass: "nsaid",
    validStrengths: ["250 mg", "500 mg"],
    typicalFunctionMs: "Ubat tahan sakit dan surut radang",
  },
  {
    canonicalName: "Diclofenac",
    aliases: ["voltaren", "cataflam", "voren", "diclofenac sodium", "diclofenac potassium"],
    drugClass: "nsaid",
    validStrengths: ["25 mg", "50 mg", "75 mg", "100 mg"],
    typicalFunctionMs: "Ubat tahan sakit dan surut bengkak atau radang",
  },
  {
    canonicalName: "Ibuprofen",
    aliases: ["brufen", "nurofen"],
    drugClass: "nsaid",
    validStrengths: ["200 mg", "400 mg", "600 mg", "100 mg/5ml"],
    typicalFunctionMs: "Ubat tahan sakit, demam, dan surut radang",
  },
  {
    canonicalName: "Celecoxib",
    aliases: ["celebrex"],
    drugClass: "nsaid",
    validStrengths: ["100 mg", "200 mg", "400 mg"],
    typicalFunctionMs: "Ubat tahan sakit dan surut radang sendi",
  },
  {
    canonicalName: "Etoricoxib",
    aliases: ["arcoxia"],
    drugClass: "nsaid",
    validStrengths: ["30 mg", "60 mg", "90 mg", "120 mg"],
    typicalFunctionMs: "Ubat tahan sakit dan surut radang sendi atau gout",
  },
  {
    canonicalName: "Naproxen",
    aliases: ["synflex", "naprosyn", "naproxen sodium"],
    drugClass: "nsaid",
    validStrengths: ["250 mg", "275 mg", "500 mg", "550 mg"],
    typicalFunctionMs: "Ubat tahan sakit dan surut radang",
  },
  {
    canonicalName: "Piroxicam",
    aliases: ["feldene"],
    drugClass: "nsaid",
    validStrengths: ["10 mg", "20 mg"],
    typicalFunctionMs: "Ubat tahan sakit dan surut radang sendi",
  },
  {
    canonicalName: "Indomethacin",
    aliases: ["indocid"],
    drugClass: "nsaid",
    validStrengths: ["25 mg", "50 mg"],
    typicalFunctionMs: "Ubat tahan sakit dan surut radang sendi atau gout",
  },

  // --- Analgesics / Antipyretics / Spasm / Gout ---
  {
    canonicalName: "Paracetamol",
    aliases: ["panadol", "pcm", "uphamol", "actimol", "acetaminophen"],
    drugClass: "analgesic",
    validStrengths: ["500 mg", "650 mg", "120 mg/5ml", "250 mg/5ml"],
    typicalFunctionMs: "Ubat melegakan demam dan sakit ringan hingga sederhana",
  },
  {
    canonicalName: "Tramadol",
    aliases: ["tramal", "acugesic"],
    drugClass: "analgesic",
    validStrengths: ["50 mg", "100 mg"],
    typicalFunctionMs: "Ubat tahan sakit sederhana hingga kuat",
  },
  {
    canonicalName: "Colchicine",
    aliases: ["colchicin"],
    drugClass: "analgesic",
    validStrengths: ["0.5 mg", "0.6 mg"],
    typicalFunctionMs: "Ubat melegakan sakit sendi akibat gout",
  },
  {
    canonicalName: "Hyoscine Butylbromide",
    aliases: ["buscopan", "hyoscine"],
    drugClass: "analgesic",
    validStrengths: ["10 mg", "20 mg"],
    typicalFunctionMs: "Ubat melegakan memulas atau kekejangan perut",
  },
  {
    canonicalName: "Orphenadrine",
    aliases: ["norgesic", "norflex"],
    drugClass: "analgesic",
    validStrengths: ["35 mg", "100 mg"],
    typicalFunctionMs: "Ubat melegakan ketegangan dan sakit otot",
  },
  {
    canonicalName: "Pregabalin",
    aliases: ["lyrica"],
    drugClass: "analgesic",
    validStrengths: ["25 mg", "50 mg", "75 mg", "150 mg"],
    typicalFunctionMs: "Ubat melegakan sakit saraf",
  },
  {
    canonicalName: "Gabapentin",
    aliases: ["neurontin"],
    drugClass: "analgesic",
    validStrengths: ["100 mg", "300 mg", "400 mg"],
    typicalFunctionMs: "Ubat melegakan sakit saraf",
  },

  // --- Antibiotics ---
  {
    canonicalName: "Amoxicillin",
    aliases: ["amoxil", "moxilen", "amoxycillin"],
    drugClass: "antibiotic",
    validStrengths: ["250 mg", "500 mg", "125 mg/5ml", "250 mg/5ml"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Amoxicillin + Clavulanate",
    aliases: ["augmentin", "co-amoxiclav", "coamoxiclav", "curam", "klamoks", "fleming"],
    drugClass: "antibiotic",
    validStrengths: [
      "375 mg",
      "625 mg",
      "1000 mg",
      "1 g",
      "250/125 mg",
      "500/125 mg",
      "875/125 mg",
      "228 mg/5ml",
      "457 mg/5ml",
    ],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Cefuroxime",
    aliases: ["zinnat"],
    drugClass: "antibiotic",
    validStrengths: ["125 mg", "250 mg", "500 mg", "125 mg/5ml"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Cephalexin",
    aliases: ["cefalexin", "keflex", "ospexin"],
    drugClass: "antibiotic",
    validStrengths: ["250 mg", "500 mg", "125 mg/5ml", "250 mg/5ml"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Azithromycin",
    aliases: ["zithromax", "azee"],
    drugClass: "antibiotic",
    validStrengths: ["250 mg", "500 mg", "200 mg/5ml"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Clarithromycin",
    aliases: ["klacid"],
    drugClass: "antibiotic",
    validStrengths: ["250 mg", "500 mg"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Erythromycin",
    aliases: ["ees", "erythromycin ethylsuccinate"],
    drugClass: "antibiotic",
    validStrengths: ["250 mg", "400 mg", "500 mg", "200 mg/5ml", "400 mg/5ml"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Doxycycline",
    aliases: ["vibramycin"],
    drugClass: "antibiotic",
    validStrengths: ["100 mg"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Ciprofloxacin",
    aliases: ["ciprobay"],
    drugClass: "antibiotic",
    validStrengths: ["250 mg", "500 mg", "750 mg"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Levofloxacin",
    aliases: ["cravit"],
    drugClass: "antibiotic",
    validStrengths: ["250 mg", "500 mg", "750 mg"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Metronidazole",
    aliases: ["flagyl"],
    drugClass: "antibiotic",
    validStrengths: ["200 mg", "400 mg"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria atau parasit",
  },
  {
    canonicalName: "Cloxacillin",
    aliases: ["orbenin"],
    drugClass: "antibiotic",
    validStrengths: ["250 mg", "500 mg"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria pada kulit atau tisu",
  },
  {
    canonicalName: "Co-trimoxazole",
    aliases: ["bactrim", "sulfamethoxazole trimethoprim"],
    drugClass: "antibiotic",
    validStrengths: ["480 mg", "960 mg", "400/80 mg", "80/400 mg", "800/160 mg", "240 mg/5ml"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria",
  },
  {
    canonicalName: "Nitrofurantoin",
    aliases: ["macrodantin"],
    drugClass: "antibiotic",
    validStrengths: ["50 mg", "100 mg"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan saluran kencing",
  },
  {
    canonicalName: "Fusidic Acid",
    aliases: ["fucidin", "sodium fusidate"],
    drugClass: "antibiotic",
    validStrengths: ["2%", "250 mg"],
    typicalFunctionMs: "Antibiotik untuk merawat jangkitan bakteria pada kulit",
  },

  // --- Antihistamines / Vertigo ---
  {
    canonicalName: "Chlorpheniramine",
    aliases: ["piriton", "cpm", "chlorphenamine"],
    drugClass: "antihistamine",
    validStrengths: ["4 mg", "2 mg/5ml"],
    typicalFunctionMs: "Ubat melegakan selsema, bersin, dan kegatalan alahan",
  },
  {
    canonicalName: "Loratadine",
    aliases: ["clarityne", "loratadin"],
    drugClass: "antihistamine",
    validStrengths: ["10 mg", "5 mg/5ml"],
    typicalFunctionMs: "Ubat melegakan selsema dan alahan tanpa mengantuk",
  },
  {
    canonicalName: "Cetirizine",
    aliases: ["zyrtec", "adezio"],
    drugClass: "antihistamine",
    validStrengths: ["10 mg", "5 mg/5ml"],
    typicalFunctionMs: "Ubat melegakan selsema, bersin, dan alahan",
  },
  {
    canonicalName: "Levocetirizine",
    aliases: ["xyzal"],
    drugClass: "antihistamine",
    validStrengths: ["5 mg"],
    typicalFunctionMs: "Ubat melegakan selsema dan kegatalan alahan",
  },
  {
    canonicalName: "Desloratadine",
    aliases: ["aerius"],
    drugClass: "antihistamine",
    validStrengths: ["5 mg"],
    typicalFunctionMs: "Ubat melegakan selsema dan alahan",
  },
  {
    canonicalName: "Fexofenadine",
    aliases: ["telfast"],
    drugClass: "antihistamine",
    validStrengths: ["60 mg", "120 mg", "180 mg"],
    typicalFunctionMs: "Ubat melegakan selsema dan alahan tanpa mengantuk",
  },
  {
    canonicalName: "Dexchlorpheniramine",
    aliases: ["polaramine"],
    drugClass: "antihistamine",
    validStrengths: ["2 mg", "6 mg"],
    typicalFunctionMs: "Ubat melegakan selsema dan kegatalan alahan",
  },
  {
    canonicalName: "Promethazine",
    aliases: ["phenergan"],
    drugClass: "antihistamine",
    validStrengths: ["10 mg", "25 mg", "5 mg/5ml"],
    typicalFunctionMs: "Ubat melegakan alahan, selsema, atau loya",
  },
  {
    canonicalName: "Cinnarizine",
    aliases: ["stugeron"],
    drugClass: "antihistamine",
    validStrengths: ["25 mg"],
    typicalFunctionMs: "Ubat melegakan pening berpusing dan mabuk perjalanan",
  },
  {
    canonicalName: "Betahistine",
    aliases: ["serc", "merislon"],
    drugClass: "antihistamine",
    validStrengths: ["6 mg", "8 mg", "16 mg", "24 mg"],
    typicalFunctionMs: "Ubat melegakan pening berpusing (vertigo)",
  },
  {
    canonicalName: "Diphenhydramine",
    aliases: ["benadryl"],
    drugClass: "cough_flu",
    validStrengths: ["25 mg", "50 mg", "10 mg/5ml", "14 mg/5ml"],
    typicalFunctionMs: "Ubat melegakan batuk, selsema, dan alahan",
  },

  // --- Gastroprotectives / GI ---
  {
    canonicalName: "Omeprazole",
    aliases: ["losec", "omez"],
    drugClass: "gastroprotective",
    validStrengths: ["20 mg", "40 mg"],
    typicalFunctionMs: "Ubat mengurangkan asid perut dan gastrik",
  },
  {
    canonicalName: "Pantoprazole",
    aliases: ["controloc"],
    drugClass: "gastroprotective",
    validStrengths: ["20 mg", "40 mg"],
    typicalFunctionMs: "Ubat mengurangkan asid perut dan gastrik",
  },
  {
    canonicalName: "Esomeprazole",
    aliases: ["nexium"],
    drugClass: "gastroprotective",
    validStrengths: ["20 mg", "40 mg"],
    typicalFunctionMs: "Ubat mengurangkan asid perut dan pedih ulu hati",
  },
  {
    canonicalName: "Rabeprazole",
    aliases: ["pariet"],
    drugClass: "gastroprotective",
    validStrengths: ["10 mg", "20 mg"],
    typicalFunctionMs: "Ubat mengurangkan asid perut dan gastrik",
  },
  {
    canonicalName: "Lansoprazole",
    aliases: ["prevacid"],
    drugClass: "gastroprotective",
    validStrengths: ["15 mg", "30 mg"],
    typicalFunctionMs: "Ubat mengurangkan asid perut dan gastrik",
  },
  {
    canonicalName: "Dexlansoprazole",
    aliases: ["dexilant"],
    drugClass: "gastroprotective",
    validStrengths: ["30 mg", "60 mg"],
    typicalFunctionMs: "Ubat mengurangkan asid perut dan pedih ulu hati",
  },
  {
    canonicalName: "Famotidine",
    aliases: ["pepcid"],
    drugClass: "gastroprotective",
    validStrengths: ["20 mg", "40 mg"],
    typicalFunctionMs: "Ubat mengurangkan asid perut dan gastrik",
  },
  {
    canonicalName: "Magnesium Trisilicate",
    aliases: ["mmt", "gelusil", "gaviscon", "antacid"],
    drugClass: "gastroprotective",
    validStrengths: ["250 mg", "500 mg", "10 ml", "15 ml"],
    typicalFunctionMs: "Ubat meneutralkan asid perut dan angin gastrik",
  },
  {
    canonicalName: "Simethicone",
    aliases: ["maalox plus", "gas-x", "dimethicone"],
    drugClass: "gastroprotective",
    validStrengths: ["40 mg", "80 mg", "125 mg"],
    typicalFunctionMs: "Ubat melegakan kembung dan angin perut",
  },
  {
    canonicalName: "Domperidone",
    aliases: ["motilium"],
    drugClass: "gastroprotective",
    validStrengths: ["10 mg"],
    typicalFunctionMs: "Ubat melegakan loya, muntah, dan kembung perut",
  },
  {
    canonicalName: "Metoclopramide",
    aliases: ["maxolon"],
    drugClass: "gastroprotective",
    validStrengths: ["10 mg"],
    typicalFunctionMs: "Ubat melegakan loya dan muntah",
  },
  {
    canonicalName: "Loperamide",
    aliases: ["imodium"],
    drugClass: "gastroprotective",
    validStrengths: ["2 mg"],
    typicalFunctionMs: "Ubat mengawal cirit-birit",
  },
  {
    canonicalName: "Prochlorperazine",
    aliases: ["stemetil"],
    drugClass: "gastroprotective",
    validStrengths: ["5 mg"],
    typicalFunctionMs: "Ubat melegakan pening, loya, dan muntah",
  },

  // --- Cough / Flu / Respiratory ---
  {
    canonicalName: "Bromhexine",
    aliases: ["bisolvon"],
    drugClass: "cough_flu",
    validStrengths: ["8 mg", "4 mg/5ml"],
    typicalFunctionMs: "Ubat mencairkan kahak dan melegakan batuk",
  },
  {
    canonicalName: "Ambroxol",
    aliases: ["mucosolvan"],
    drugClass: "cough_flu",
    validStrengths: ["30 mg", "15 mg/5ml", "30 mg/5ml"],
    typicalFunctionMs: "Ubat mencairkan kahak dan melegakan batuk",
  },
  {
    canonicalName: "Acetylcysteine",
    aliases: ["fluimucil", "nac"],
    drugClass: "cough_flu",
    validStrengths: ["100 mg", "200 mg", "600 mg"],
    typicalFunctionMs: "Ubat mencairkan kahak pekat",
  },
  {
    canonicalName: "Carbocisteine",
    aliases: ["rhinathiol"],
    drugClass: "cough_flu",
    validStrengths: ["375 mg", "250 mg/5ml"],
    typicalFunctionMs: "Ubat mencairkan kahak",
  },
  {
    canonicalName: "Dextromethorphan",
    aliases: ["tussidex", "robitussin"],
    drugClass: "cough_flu",
    validStrengths: ["15 mg", "15 mg/5ml"],
    typicalFunctionMs: "Ubat meredakan batuk kering",
  },
  {
    canonicalName: "Salbutamol",
    aliases: ["ventolin"],
    drugClass: "cough_flu",
    validStrengths: ["2 mg", "4 mg", "100 mcg", "2 mg/5ml"],
    typicalFunctionMs: "Ubat membuka saluran pernafasan dan melegakan lelah",
  },
  {
    canonicalName: "Montelukast",
    aliases: ["singulair"],
    drugClass: "cough_flu",
    validStrengths: ["4 mg", "5 mg", "10 mg"],
    typicalFunctionMs: "Ubat mengawal lelah dan alahan saluran pernafasan",
  },
  {
    canonicalName: "Clarinase",
    aliases: ["loratadine pseudoephedrine", "pseudoephedrine"],
    drugClass: "cough_flu",
    validStrengths: ["60 mg", "120 mg", "5/120 mg", "5 mg/120 mg"],
    typicalFunctionMs: "Ubat melegakan hidung tersumbat dan selsema",
  },

  // --- Laxatives ---
  {
    canonicalName: "Bisacodyl",
    aliases: ["dulcolax"],
    drugClass: "laxative",
    validStrengths: ["5 mg", "10 mg"],
    typicalFunctionMs: "Ubat pencahar untuk melegakan sembelit",
  },
  {
    canonicalName: "Lactulose",
    aliases: ["duphalac"],
    drugClass: "laxative",
    validStrengths: ["10 ml", "15 ml", "3.35 g/5ml"],
    typicalFunctionMs: "Ubat pelembut najis untuk melegakan sembelit",
  },
  {
    canonicalName: "Senna",
    aliases: ["senokot", "sennosides"],
    drugClass: "laxative",
    validStrengths: ["7.5 mg", "12 mg"],
    typicalFunctionMs: "Ubat pencahar untuk melegakan sembelit",
  },
  {
    canonicalName: "Macrogol",
    aliases: ["forlax"],
    drugClass: "laxative",
    validStrengths: ["4 g", "10 g"],
    typicalFunctionMs: "Ubat melegakan sembelit",
  },
  {
    canonicalName: "Ispaghula Husk",
    aliases: ["fybogel", "metamucil"],
    drugClass: "laxative",
    validStrengths: ["3.5 g"],
    typicalFunctionMs: "Serat pelawas untuk melegakan sembelit",
  },

  // --- Common Chronic Clinic Medications ---
  {
    canonicalName: "Amlodipine",
    aliases: ["norvasc"],
    drugClass: "antihypertensive",
    validStrengths: ["2.5 mg", "5 mg", "10 mg"],
    typicalFunctionMs: "Ubat mengawal tekanan darah tinggi",
  },
  {
    canonicalName: "Perindopril",
    aliases: ["coversyl"],
    drugClass: "antihypertensive",
    validStrengths: ["2 mg", "4 mg", "8 mg"],
    typicalFunctionMs: "Ubat mengawal tekanan darah tinggi",
  },
  {
    canonicalName: "Losartan",
    aliases: ["cozaar"],
    drugClass: "antihypertensive",
    validStrengths: ["25 mg", "50 mg", "100 mg"],
    typicalFunctionMs: "Ubat mengawal tekanan darah tinggi",
  },
  {
    canonicalName: "Telmisartan",
    aliases: ["micardis"],
    drugClass: "antihypertensive",
    validStrengths: ["40 mg", "80 mg"],
    typicalFunctionMs: "Ubat mengawal tekanan darah tinggi",
  },
  {
    canonicalName: "Bisoprolol",
    aliases: ["concor"],
    drugClass: "antihypertensive",
    validStrengths: ["2.5 mg", "5 mg", "10 mg"],
    typicalFunctionMs: "Ubat mengawal tekanan darah dan degupan jantung",
  },
  {
    canonicalName: "Atenolol",
    aliases: ["tenormin"],
    drugClass: "antihypertensive",
    validStrengths: ["25 mg", "50 mg", "100 mg"],
    typicalFunctionMs: "Ubat mengawal tekanan darah tinggi",
  },
  {
    canonicalName: "Hydrochlorothiazide",
    aliases: ["hctz"],
    drugClass: "antihypertensive",
    validStrengths: ["12.5 mg", "25 mg"],
    typicalFunctionMs: "Ubat lawas kencing untuk mengawal tekanan darah tinggi",
  },
  {
    canonicalName: "Metformin",
    aliases: ["glucophage"],
    drugClass: "antidiabetic",
    validStrengths: ["500 mg", "750 mg", "850 mg", "1000 mg"],
    typicalFunctionMs: "Ubat mengawal paras gula dalam darah",
  },
  {
    canonicalName: "Gliclazide",
    aliases: ["diamicron"],
    drugClass: "antidiabetic",
    validStrengths: ["30 mg", "60 mg", "80 mg"],
    typicalFunctionMs: "Ubat mengawal paras gula dalam darah",
  },
  {
    canonicalName: "Empagliflozin",
    aliases: ["jardiance"],
    drugClass: "antidiabetic",
    validStrengths: ["10 mg", "25 mg"],
    typicalFunctionMs: "Ubat mengawal paras gula dalam darah",
  },
  {
    canonicalName: "Atorvastatin",
    aliases: ["lipitor"],
    drugClass: "lipid_lowering",
    validStrengths: ["10 mg", "20 mg", "40 mg", "80 mg"],
    typicalFunctionMs: "Ubat menurunkan paras kolesterol",
  },
  {
    canonicalName: "Simvastatin",
    aliases: ["zocor"],
    drugClass: "lipid_lowering",
    validStrengths: ["10 mg", "20 mg", "40 mg"],
    typicalFunctionMs: "Ubat menurunkan paras kolesterol",
  },
  {
    canonicalName: "Rosuvastatin",
    aliases: ["crestor"],
    drugClass: "lipid_lowering",
    validStrengths: ["5 mg", "10 mg", "20 mg", "40 mg"],
    typicalFunctionMs: "Ubat menurunkan paras kolesterol",
  },
  {
    canonicalName: "Prednisolone",
    aliases: ["prednisolon"],
    drugClass: "corticosteroid",
    validStrengths: ["5 mg", "10 mg", "20 mg"],
    typicalFunctionMs: "Ubat steroid untuk mengurangkan radang atau alahan teruk",
  },
  {
    canonicalName: "Dexamethasone",
    aliases: ["dexa"],
    drugClass: "corticosteroid",
    validStrengths: ["0.5 mg", "4 mg"],
    typicalFunctionMs: "Ubat steroid untuk mengurangkan radang atau alahan",
  },
  {
    canonicalName: "Hydrocortisone",
    aliases: ["hydrocort"],
    drugClass: "corticosteroid",
    validStrengths: ["1%", "10 mg", "20 mg"],
    typicalFunctionMs: "Ubat steroid untuk mengurangkan radang dan kegatalan kulit",
  },
  {
    canonicalName: "Betamethasone",
    aliases: ["betnovate"],
    drugClass: "corticosteroid",
    validStrengths: ["0.05%", "0.1%", "0.5 mg"],
    typicalFunctionMs: "Ubat steroid untuk mengurangkan radang dan alahan kulit",
  },
  {
    canonicalName: "Allopurinol",
    aliases: ["zyloric"],
    drugClass: "other",
    validStrengths: ["100 mg", "300 mg"],
    typicalFunctionMs: "Ubat menurunkan asid urik untuk mencegah gout",
  },
  {
    canonicalName: "Serratiopeptidase",
    aliases: ["danzen", "papase", "prolase"],
    drugClass: "other",
    validStrengths: ["5 mg", "10 mg"],
    typicalFunctionMs: "Ubat mengurangkan bengkak dan radang",
  },
  {
    canonicalName: "Mecobalamin",
    aliases: ["methycobal"],
    drugClass: "other",
    validStrengths: ["500 mcg", "0.5 mg"],
    typicalFunctionMs: "Vitamin saraf untuk melegakan kebas",
  },
  {
    canonicalName: "Clopidogrel",
    aliases: ["plavix"],
    drugClass: "other",
    validStrengths: ["75 mg"],
    typicalFunctionMs: "Ubat cair darah untuk melindungi jantung dan saluran darah",
  },
  {
    canonicalName: "Levothyroxine",
    aliases: ["eltroxin", "euthyrox", "thyroxine"],
    drugClass: "other",
    validStrengths: ["25 mcg", "50 mcg", "75 mcg", "100 mcg"],
    typicalFunctionMs: "Ubat hormon tiroid",
  },
];

type RatioStrengthParts = {
  part1: number;
  part2: number;
  unit: string;
  sumMg: number | null;
};

type ParsedDrugInput = {
  alphaName: string;
  numericValue: number | null;
  unit: string | null;
  rawStrength: string | null;
  ratioParts: RatioStrengthParts | null;
};

const FORM_WORDS_PATTERN =
  /\b(?:tab|tablet|tablets|cap|capsule|capsules|syrup|syr|susp|suspension|ubat|cream|krim|ointment|gel|lotion|drops|drop|inhaler|spray|sachet|oral|solution)\b/g;

function toMgEquivalent(value: number, unit: string): number | null {
  if (unit === "mg") return value;
  if (unit === "g") return value * 1000;
  if (unit === "mcg") return value / 1000;
  return null;
}

function parseDrugInput(raw: string): ParsedDrugInput {
  const cleaned = raw.trim();

  let rawStrength: string | null = null;
  let numericValue: number | null = null;
  let unit: string | null = null;
  let ratioParts: RatioStrengthParts | null = null;
  let nameWithoutStrength = cleaned;

  // 1. Concentration per volume (e.g. "250 mg/5ml", "250mg / 5 ml", "3.35 g/5ml")
  const concMatch = /(\d+(?:\.\d+)?)\s*(mg|mcg|g)\s*\/\s*(\d+(?:\.\d+)?)\s*(ml)\b/i.exec(cleaned);
  // 2. Dual-ingredient ratio strength (e.g. "500/125 mg", "500mg/125mg", "5 mg/120 mg")
  const ratioMatch = !concMatch
    ? /(\d+(?:\.\d+)?)\s*(mg|mcg|g)?\s*\/\s*(\d+(?:\.\d+)?)\s*(mg|mcg|g)\b/i.exec(cleaned)
    : null;
  // 3. Topical percentage strength (e.g. "1%", "0.05%")
  const pctMatch = !concMatch && !ratioMatch ? /(\d+(?:\.\d+)?)\s*%/i.exec(cleaned) : null;
  // 4. Standard single strength with unit (e.g. "500 mg", "50 mcg", "10 ml", "2505ml")
  const singleMatch =
    !concMatch && !ratioMatch && !pctMatch
      ? /(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu)\b/i.exec(cleaned)
      : null;
  // 5. Trailing unitless number (e.g. "Meloxicam 7.5", "MOLAXICON 75")
  const bareMatch =
    !concMatch && !ratioMatch && !pctMatch && !singleMatch
      ? /\b(\d+(?:\.\d+)?)\s*$/.exec(cleaned)
      : null;

  const matched = concMatch ?? ratioMatch ?? pctMatch ?? singleMatch ?? bareMatch;
  if (matched) {
    rawStrength = matched[0].trim();
    nameWithoutStrength =
      cleaned.slice(0, matched.index) + cleaned.slice(matched.index + matched[0].length);
  }

  if (concMatch) {
    numericValue = Number.parseFloat(concMatch[1]);
    const u1 = concMatch[2].toLowerCase();
    const vol = concMatch[3];
    const u2 = concMatch[4].toLowerCase();
    unit = `${u1}/${vol}${u2}`;
  } else if (ratioMatch) {
    const p1 = Number.parseFloat(ratioMatch[1]);
    const u1 = ratioMatch[2]?.toLowerCase();
    const p2 = Number.parseFloat(ratioMatch[3]);
    const u2 = ratioMatch[4].toLowerCase();
    const effectiveUnit = u1 ?? u2;
    numericValue = p1;
    unit = effectiveUnit;
    const mg1 = toMgEquivalent(p1, effectiveUnit);
    const mg2 = toMgEquivalent(p2, u2);
    ratioParts = {
      part1: p1,
      part2: p2,
      unit: u2,
      sumMg: mg1 !== null && mg2 !== null ? mg1 + mg2 : null,
    };
  } else if (pctMatch) {
    numericValue = Number.parseFloat(pctMatch[1]);
    unit = "%";
  } else if (singleMatch) {
    numericValue = Number.parseFloat(singleMatch[1]);
    unit = singleMatch[2].toLowerCase();
  } else if (bareMatch) {
    numericValue = Number.parseFloat(bareMatch[1]);
    unit = null;
  }

  if (numericValue !== null && !Number.isFinite(numericValue)) {
    numericValue = null;
  }

  const alphaName = nameWithoutStrength
    .toLowerCase()
    .replace(/[^a-z+\s-]/g, " ")
    .replace(FORM_WORDS_PATTERN, " ")
    .replace(/\s+/g, " ")
    .trim();

  return { alphaName, numericValue, unit, rawStrength, ratioParts };
}

type ParsedStrengthEntry =
  | { kind: "single"; value: number; unit: string; mgEquivalent: number | null }
  | { kind: "conc"; value: number; numUnit: string; perMl: number; unit: string }
  | { kind: "ratio"; part1: number; part2: number; unit: string; sumMg: number | null };

function parseStrengthEntry(strength: string): ParsedStrengthEntry | null {
  const s = strength.trim();

  const conc = /^(\d+(?:\.\d+)?)\s*(mg|mcg|g)\s*\/\s*(\d+(?:\.\d+)?)\s*(ml)$/i.exec(s);
  if (conc) {
    const value = Number.parseFloat(conc[1]);
    const numUnit = conc[2].toLowerCase();
    const perMl = Number.parseFloat(conc[3]);
    const volUnit = conc[4].toLowerCase();
    return {
      kind: "conc",
      value,
      numUnit,
      perMl,
      unit: `${numUnit}/${conc[3]}${volUnit}`,
    };
  }

  const ratio = /^(\d+(?:\.\d+)?)\s*(mg|mcg|g)?\s*\/\s*(\d+(?:\.\d+)?)\s*(mg|mcg|g)$/i.exec(s);
  if (ratio) {
    const part1 = Number.parseFloat(ratio[1]);
    const u1 = (ratio[2] ?? ratio[4]).toLowerCase();
    const part2 = Number.parseFloat(ratio[3]);
    const u2 = ratio[4].toLowerCase();
    const mg1 = toMgEquivalent(part1, u1);
    const mg2 = toMgEquivalent(part2, u2);
    return {
      kind: "ratio",
      part1,
      part2,
      unit: u2,
      sumMg: mg1 !== null && mg2 !== null ? mg1 + mg2 : null,
    };
  }

  const pct = /^(\d+(?:\.\d+)?)\s*%$/.exec(s);
  if (pct) {
    return { kind: "single", value: Number.parseFloat(pct[1]), unit: "%", mgEquivalent: null };
  }

  const single = /^(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu)$/i.exec(s);
  if (single) {
    const value = Number.parseFloat(single[1]);
    const unit = single[2].toLowerCase();
    return { kind: "single", value, unit, mgEquivalent: toMgEquivalent(value, unit) };
  }

  return null;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function handwritingSkeleton(s: string): string {
  // Collapse common cursive handwriting confusions (m/n, l/i, c/k, o/a/e) to
  // catch misreads like "molaxicon" <-> "meloxicam".
  return s
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/ph/g, "f")
    .replace(/[ckq]/g, "k")
    .replace(/[mn]/g, "n")
    .replace(/[aeiouy]+/g, "");
}

function bigramDice(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) ?? 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) ?? 0;
    if (count > 0) {
      intersection += 1;
      bigramsA.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function computeNameSimilarity(queryAlpha: string, targetRaw: string): number {
  const q = queryAlpha.replace(/[^a-z]/g, "");
  const t = targetRaw.toLowerCase().replace(/[^a-z]/g, "");
  if (!q || !t) return 0;
  if (q === t) return 1;

  // Short abbreviations (like "pcm", "mmt", "cpm") must match almost exactly.
  if (q.length <= 3 || t.length <= 3) {
    return q === t ? 1 : 0;
  }

  const maxLen = Math.max(q.length, t.length);
  const editSim = 1 - levenshteinDistance(q, t) / maxLen;
  const diceSim = bigramDice(q, t);

  const skelQ = handwritingSkeleton(q);
  const skelT = handwritingSkeleton(t);
  const skelSim =
    skelQ.length >= 3 && skelT.length >= 3
      ? 1 - levenshteinDistance(skelQ, skelT) / Math.max(skelQ.length, skelT.length)
      : editSim;

  const firstCharBonus = q[0] === t[0] ? 0.05 : 0;
  return Math.min(0.99, editSim * 0.45 + skelSim * 0.35 + diceSim * 0.2 + firstCharBonus);
}

type StrengthCheckResult = {
  exactValid: boolean;
  decimalDropDetected: boolean;
  suggestedStrength: string | null;
};

function evaluateStrengthAgainstEntry(
  parsed: ParsedDrugInput,
  entry: DrugDictionaryEntry,
): StrengthCheckResult {
  if (parsed.numericValue === null && parsed.ratioParts === null) {
    return {
      exactValid: true,
      decimalDropDetected: false,
      suggestedStrength: entry.validStrengths[0] ?? null,
    };
  }

  // Handle dual-ingredient ratio inputs (e.g. "500/125 mg", "5 mg/120 mg", "80/400 mg")
  if (parsed.ratioParts) {
    const { part1, part2, unit: ratioUnit, sumMg } = parsed.ratioParts;
    for (const valid of entry.validStrengths) {
      const p = parseStrengthEntry(valid);
      if (!p) continue;
      if (p.kind === "ratio" && p.unit === ratioUnit) {
        const directMatch = Math.abs(p.part1 - part1) < 1e-6 && Math.abs(p.part2 - part2) < 1e-6;
        const swappedMatch = Math.abs(p.part1 - part2) < 1e-6 && Math.abs(p.part2 - part1) < 1e-6;
        if (directMatch || swappedMatch) {
          return { exactValid: true, decimalDropDetected: false, suggestedStrength: valid };
        }
      }
      if (p.kind === "single" && sumMg !== null && p.mgEquivalent !== null) {
        if (Math.abs(p.mgEquivalent - sumMg) < 1e-6) {
          return { exactValid: true, decimalDropDetected: false, suggestedStrength: valid };
        }
      }
    }
    return {
      exactValid: false,
      decimalDropDetected: false,
      suggestedStrength: entry.validStrengths[0] ?? null,
    };
  }

  const numericValue = parsed.numericValue as number;
  const inputUnit = parsed.unit;
  const inputMg = inputUnit ? toMgEquivalent(numericValue, inputUnit) : null;

  for (const valid of entry.validStrengths) {
    const p = parseStrengthEntry(valid);
    if (!p) continue;
    if (p.kind === "conc") {
      if (inputUnit === p.unit && Math.abs(p.value - numericValue) < 1e-6) {
        return { exactValid: true, decimalDropDetected: false, suggestedStrength: valid };
      }
      if (!inputUnit && Math.abs(p.value - numericValue) < 1e-6) {
        return { exactValid: true, decimalDropDetected: false, suggestedStrength: valid };
      }
      continue;
    }
    if (p.kind === "single") {
      if (inputUnit && p.unit === inputUnit && Math.abs(p.value - numericValue) < 1e-6) {
        return { exactValid: true, decimalDropDetected: false, suggestedStrength: valid };
      }
      if (!inputUnit && Math.abs(p.value - numericValue) < 1e-6) {
        return { exactValid: true, decimalDropDetected: false, suggestedStrength: valid };
      }
      if (
        p.mgEquivalent !== null &&
        inputMg !== null &&
        Math.abs(p.mgEquivalent - inputMg) < 1e-6
      ) {
        return { exactValid: true, decimalDropDetected: false, suggestedStrength: valid };
      }
    }
  }

  // Check dropped slash/unit in pediatric syrups (e.g. "Paracetamol 2505ml" -> "250 mg/5ml")
  if (inputUnit === "ml" && Number.isInteger(numericValue) && numericValue >= 15) {
    for (const valid of entry.validStrengths) {
      const p = parseStrengthEntry(valid);
      if (p?.kind === "conc") {
        const fused = Number(`${p.value}${p.perMl}`);
        if (Number.isFinite(fused) && Math.abs(fused - numericValue) < 1e-6) {
          return { exactValid: false, decimalDropDetected: true, suggestedStrength: valid };
        }
      }
    }
  }

  // Check decimal-point drop (e.g. "75" -> "7.5 mg", "25" -> "2.5 mg", "125" -> "12.5 mg", "5" -> "0.5 mg").
  // When an explicit unit is written on the label, only compare against strengths with the SAME unit
  // so "50 mcg" never falsely matches "5 mg".
  for (const divisor of [10, 100]) {
    const shifted = numericValue / divisor;
    for (const valid of entry.validStrengths) {
      const p = parseStrengthEntry(valid);
      if (!p || p.kind !== "single") continue;
      if (inputUnit && p.unit !== inputUnit) continue;
      if (Math.abs(p.value - shifted) < 1e-6) {
        return { exactValid: false, decimalDropDetected: true, suggestedStrength: valid };
      }
    }
  }

  return {
    exactValid: false,
    decimalDropDetected: false,
    suggestedStrength: entry.validStrengths[0] ?? null,
  };
}

/**
 * Maps handwritten `Untuk:` / `For:` indication text to primary (ranking-boost) and
 * clinically compatible (guardrail-safe) drug classes.
 */
function analyzeIndicationClasses(indication: string | null | undefined): {
  primary: DrugClass[];
  compatible: DrugClass[];
} {
  if (!indication || !indication.trim()) return { primary: [], compatible: [] };
  const text = indication.trim().toLowerCase();
  const primary = new Set<DrugClass>();
  const compatible = new Set<DrugClass>();
  const addPrimary = (...cls: DrugClass[]) => {
    for (const c of cls) {
      primary.add(c);
      compatible.add(c);
    }
  };
  const addCompatible = (...cls: DrugClass[]) => {
    for (const c of cls) compatible.add(c);
  };

  // Check GI-specific pain BEFORE generic pain so "gastric pain" / "sakit ulu hati" maps accurately.
  const isGiPain =
    /\b(?:gastric|gastrik|stomach|abdominal|perut|pedih\s+ulu\s+hati|sakit\s+ulu\s+hati|ulu\s+hati|epigastric|senak|sebu|heartburn|reflux|gerd|angin|ulcer|kembung|bloat)\b|胃/.test(
      text,
    );
  if (isGiPain) {
    addPrimary("gastroprotective", "analgesic");
  }

  const isThroatOrEar = /\b(?:throat|tekak|tonsil|pharyngitis|sinus|earache|telinga)\b|喉咙|喉嚨/.test(
    text,
  );
  if (isThroatOrEar) {
    addPrimary("cough_flu", "analgesic", "nsaid", "antibiotic");
    addCompatible("antihistamine", "corticosteroid");
  }

  const isDental = /\b(?:gigi|tooth|toothache|dental|gusi|gum)\b|牙痛/.test(text);
  if (isDental) {
    addPrimary("nsaid", "analgesic");
    addCompatible("antibiotic");
  }

  if (
    /\b(?:pain|ache|sakit|bengkak|radang|sendi|otot|urat|lutut|belakang|pinggang|kepala|gout|sprain|inflammation|backache|headache|migraine|bodyache|swelling)\b|痛|止痛|消炎/.test(
      text,
    ) &&
    !isGiPain &&
    !isThroatOrEar &&
    !isDental
  ) {
    addPrimary("nsaid", "analgesic");
    addCompatible("corticosteroid");
  }

  if (/\b(?:fever|demam|panas|pyrexia)\b|发烧|發燒|காய்ச்சல்/.test(text)) {
    addPrimary("analgesic", "nsaid");
    addCompatible("antibiotic");
  }

  if (
    /\b(?:infection|jangkitan|kuman|bakteria|bacteria|antibiotik|antibiotic|bisul|nanah|uti|luka|wound|abscess|boil)\b|感染|消炎抗菌/.test(
      text,
    )
  ) {
    addPrimary("antibiotic");
  }

  if (/\b(?:cough|batuk|kahak|phlegm|wheez|wheezing|asthma|lelah|semput)\b|咳|痰|哮喘/.test(text)) {
    addPrimary("cough_flu", "antihistamine");
    addCompatible("corticosteroid", "antibiotic");
  }

  if (
    /\b(?:flu|cold|runny\s+nose|selsema|selesema|bersin|resdung|allergy|allergic|alahan|itch|itchy|gatal|rash|ruam|urticaria|hives)\b|感冒|流鼻涕|敏感/.test(
      text,
    )
  ) {
    addPrimary("antihistamine", "cough_flu", "corticosteroid");
    if (/\b(?:rash|ruam|skin|kulit)\b/.test(text)) {
      addCompatible("antibiotic");
    }
  }

  if (/\b(?:vertigo|pening|dizzy|dizziness|giddiness|mabuk)\b|头晕|頭暈/.test(text)) {
    addPrimary("antihistamine", "gastroprotective");
  }

  if (/\b(?:vomit|vomiting|nausea|muntah|loya)\b|呕|吐/.test(text)) {
    addPrimary("gastroprotective");
    addCompatible("antihistamine");
  }

  if (/\b(?:diarrhoea|diarrhea|cirit|food\s+poisoning)\b|腹泻|肚疴/.test(text)) {
    addPrimary("gastroprotective");
    addCompatible("antibiotic");
  }

  if (/\b(?:constipation|sembelit|lawas|stool|laxative|buang\s+air\s+besar)\b|便秘|通便/.test(text)) {
    addPrimary("laxative");
  }

  if (/\b(?:blood\s+pressure|hypertension|bp|darah\s+tinggi)\b|血压|血壓/.test(text)) {
    addPrimary("antihypertensive");
  }

  if (/\b(?:diabetes|diabetic|sugar|kencing\s+manis|gula)\b|血糖|糖尿病/.test(text)) {
    addPrimary("antidiabetic");
  }

  if (/\b(?:cholesterol|kolesterol|lipid)\b|胆固醇|膽固醇/.test(text)) {
    addPrimary("lipid_lowering");
  }

  return { primary: [...primary], compatible: [...compatible] };
}

export function inferIndicationClasses(indication: string | null | undefined): DrugClass[] {
  return analyzeIndicationClasses(indication).compatible;
}

function inferFunctionTextClasses(medicineFunction?: ScanResult["medicineFunction"]): DrugClass[] {
  if (!medicineFunction) return [];
  const combined = Object.values(medicineFunction).join(" ").toLowerCase();
  if (!combined.trim()) return [];

  const detected = new Set<DrugClass>();
  if (/pencahar|sembelit|pergerakan\s+usus|pelembut\s+najis|laxative|constipation|通便|泻药|瀉藥|便秘|மலச்சிக்கல்/.test(combined)) {
    detected.add("laxative");
  }
  if (/antibiotik|jangkitan\s+bakteria|antibiotic|抗生素|细菌感染|細菌感染|ஆன்டிபயாடிக்|பாக்டீரியா/.test(combined)) {
    detected.add("antibiotic");
  }
  if (/tahan\s+sakit|melegakan\s+sakit|surut\s+radang|surut\s+bengkak|止痛|消炎|வலி/.test(combined)) {
    detected.add("nsaid");
    detected.add("analgesic");
  }
  if (/tekanan\s+darah|darah\s+tinggi|血压|血壓|இரத்த\s*அழுத்தம்/.test(combined)) {
    detected.add("antihypertensive");
  }
  if (/kencing\s+manis|paras\s+gula|血糖|糖尿病|நீரிழிவு|சர்க்கரை/.test(combined)) {
    detected.add("antidiabetic");
  }
  if (/kolesterol|胆固醇|膽固醇|கொலஸ்ட்ரால்/.test(combined)) {
    detected.add("lipid_lowering");
  }
  return [...detected];
}

const ANTIBIOTIC_OR_FINISH_WARNING_PATTERN =
  /(?:antibiotik|antibiotic|habiskan\s+(?:semua|keseluruhan|kursus|ubat)|lengkapkan\s+kursus|complete\s+(?:this\s+|the\s+|full\s+)?course|finish\s+(?:all|full|the)\s+course|抗生素|服完.*(?:疗程|抗生素)|完成.*疗程|食晒.*(?:療程|抗生素)|ஆன்டிபயாடிக்|முழுமையாக\s*முடிக்க)/iu;

const DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN =
  /(?:mengantuk|kantuk|jangan\s+memandu|elakkan\s+alkohol|drowsiness|do\s+not\s+drive|operate\s+machinery|avoid\s+alcohol|嗜睡|不要驾驶|请勿驾驶|避免饮酒|眼瞓|請勿駕駛|唔好揸車|避免飲酒|தூக்கம்|மயக்கம்|மதுவை|மது\s*அருந்த)/iu;

const GASTRIC_BOILERPLATE_PATTERN =
  /(?:(?:sakit|pedih)\s+perut.*(?:hentikan|berhenti|jumpa\s+doktor)|gastric\s+pain|胃痛.*(?:停药|就医)|胃痛.*(?:停藥|睇醫生)|வயிற்று\s*வலி)/iu;

export function hasAntibioticOrFinishWarning(text: string): boolean {
  return ANTIBIOTIC_OR_FINISH_WARNING_PATTERN.test(text);
}

function stripMatchingLines(text: string, pattern: RegExp): string {
  if (!text.trim()) return "";
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !pattern.test(line))
    .join("\n");
}

export function stripAntibioticLines(text: string): string {
  return stripMatchingLines(text, ANTIBIOTIC_OR_FINISH_WARNING_PATTERN);
}

/**
 * Finds closest Malaysian clinic drug matches for an OCR/normalized drug string,
 * incorporating fuzzy name similarity, faint-decimal strength matching, and `Untuk:` indication.
 */
export function findDrugCandidates(
  drugText: string,
  handwrittenIndication?: string | null,
  limit = 4,
): { exactEntry: DrugDictionaryEntry | null; parsed: ParsedDrugInput; candidates: DrugCandidateMatch[] } {
  const parsed = parseDrugInput(drugText);
  const indicationClasses = inferIndicationClasses(handwrittenIndication);

  if (!parsed.alphaName) {
    return { exactEntry: null, parsed, candidates: [] };
  }

  let exactEntry: DrugDictionaryEntry | null = null;
  const scored: DrugCandidateMatch[] = [];

  for (const entry of MALAYSIAN_DRUG_DICTIONARY) {
    const names = [entry.canonicalName, ...entry.aliases];
    let bestNameSim = 0;
    for (const candidateName of names) {
      const sim = computeNameSimilarity(parsed.alphaName, candidateName);
      if (sim > bestNameSim) bestNameSim = sim;
    }

    if (bestNameSim >= 0.94) {
      if (!exactEntry || bestNameSim === 1) {
        exactEntry = entry;
      }
    }

    if (bestNameSim < 0.48) continue;

    const strengthCheck = evaluateStrengthAgainstEntry(parsed, entry);
    const matchesIndication =
      indicationClasses.length > 0 && indicationClasses.includes(entry.drugClass);

    let compositeScore = bestNameSim;
    if (parsed.numericValue !== null) {
      if (strengthCheck.exactValid) compositeScore += 0.1;
      else if (strengthCheck.decimalDropDetected) compositeScore += 0.09;
      else compositeScore -= 0.06;
    }
    if (matchesIndication) {
      compositeScore += 0.12;
    } else if (indicationClasses.length > 0) {
      compositeScore -= 0.05;
    }

    const suggestedStrength = strengthCheck.suggestedStrength;
    const suggestedFullName = suggestedStrength
      ? `${entry.canonicalName} ${suggestedStrength}`
      : entry.canonicalName;

    scored.push({
      canonicalName: entry.canonicalName,
      drugClass: entry.drugClass,
      validStrengths: [...entry.validStrengths],
      suggestedStrength,
      suggestedFullName,
      nameSimilarity: Math.round(bestNameSim * 1000) / 1000,
      similarityScore: Math.round(Math.min(1, Math.max(0, compositeScore)) * 1000) / 1000,
      matchesIndication,
      decimalDropDetected: strengthCheck.decimalDropDetected,
      typicalFunctionMs: entry.typicalFunctionMs,
    });
  }

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  return {
    exactEntry,
    parsed,
    candidates: scored.slice(0, limit),
  };
}

/**
 * Layer 2 deterministic clinical & drug validator. Runs immediately after Pass 1.
 */
export function validateExtraction(input: Pass1Extraction | ScanResult): ValidationReport {
  const pass1: Pass1Extraction =
    "scanResult" in input
      ? input
      : (normalizePass1Extraction(input) ?? {
          handwritten_indication: input.handwrittenIndication ?? null,
          raw_ocr_drug_name: input.rawOcrDrugName ?? input.medicineName,
          normalized_drug_name: input.medicineName,
          drug_class: input.drugClass ?? "unknown",
          dosage: input.dosageAmount,
          meal_rule: input.mealRelation,
          warnings: input.warnings,
          must_finish_course: input.courseCompletion === "must_finish",
          checkbox_states: {
            gastric_pain_after_food: "not_present",
            drowsiness_avoid_alcohol: "not_present",
            complete_antibiotic_course: "not_present",
          },
          extraction_confidence: input.confidence ?? (input.needsReview ? 0.5 : 0.9),
          scanResult: input,
        });

  const flags: ValidationFlag[] = [];
  const primarySearch = findDrugCandidates(
    pass1.normalized_drug_name || pass1.raw_ocr_drug_name,
    pass1.handwritten_indication,
  );
  const ocrSearch =
    pass1.raw_ocr_drug_name && pass1.raw_ocr_drug_name !== pass1.normalized_drug_name
      ? findDrugCandidates(pass1.raw_ocr_drug_name, pass1.handwritten_indication)
      : primarySearch;

  const matchedDrug = primarySearch.exactEntry ?? ocrSearch.exactEntry;
  const parsed = primarySearch.parsed.alphaName ? primarySearch.parsed : ocrSearch.parsed;

  // Merge unique candidate matches preferring highest similarity score
  const candidateMap = new Map<string, DrugCandidateMatch>();
  for (const c of [...primarySearch.candidates, ...ocrSearch.candidates]) {
    const prev = candidateMap.get(c.canonicalName);
    if (!prev || c.similarityScore > prev.similarityScore) {
      candidateMap.set(c.canonicalName, c);
    }
  }
  const candidateMatches = [...candidateMap.values()]
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, 4);

  const inferredIndicationClasses = inferIndicationClasses(pass1.handwritten_indication);

  let strengthValid = true;
  if (!matchedDrug) {
    const topCandidate = candidateMatches[0];
    const looksLikeMisread =
      !parsed.alphaName ||
      Boolean(topCandidate && (topCandidate.similarityScore >= 0.65 || topCandidate.decimalDropDetected));
    flags.push({
      code: "unknown_drug_name",
      severity: looksLikeMisread || pass1.extraction_confidence < 0.85 ? "critical" : "warning",
      message: topCandidate
        ? `Unrecognized drug '${pass1.normalized_drug_name || pass1.raw_ocr_drug_name}'. Closest Malaysian clinic candidate: '${topCandidate.suggestedFullName}' (${topCandidate.drugClass}).`
        : `Unrecognized or illegible drug name '${pass1.normalized_drug_name || pass1.raw_ocr_drug_name}'.`,
    });
    if (topCandidate?.decimalDropDetected && parsed.rawStrength) {
      strengthValid = false;
      flags.push({
        code: "suspected_decimal_drop",
        severity: "critical",
        message: `Extracted strength '${parsed.rawStrength}' is likely a faint decimal point for '${topCandidate.suggestedFullName}'.`,
      });
    }
  } else {
    const strengthCheck = evaluateStrengthAgainstEntry(parsed, matchedDrug);
    strengthValid = strengthCheck.exactValid;
    if (!strengthCheck.exactValid && parsed.rawStrength) {
      flags.push({
        code: "invalid_strength",
        severity: "critical",
        message: `Strength '${parsed.rawStrength}' is invalid for ${matchedDrug.canonicalName} (valid strengths: ${matchedDrug.validStrengths.join(", ")}).`,
      });
      if (strengthCheck.decimalDropDetected && strengthCheck.suggestedStrength) {
        flags.push({
          code: "suspected_decimal_drop",
          severity: "critical",
          message: `Suspected faint decimal point: '${parsed.rawStrength}' should likely be '${matchedDrug.canonicalName} ${strengthCheck.suggestedStrength}'.`,
        });
      }
    }
  }

  const effectiveDrugClass: DrugClass = matchedDrug
    ? matchedDrug.drugClass
    : pass1.drug_class !== "unknown"
      ? pass1.drug_class
      : (candidateMatches[0]?.drugClass ?? "unknown");

  const allWarningText = [
    pass1.warnings,
    pass1.scanResult.warnings,
    ...(pass1.scanResult.warningTranslations
      ? Object.values(pass1.scanResult.warningTranslations)
      : []),
  ].join("\n");

  // Hard Clinical Guardrail 1: Non-antibiotics must NEVER carry must_finish_course or antibiotic warnings
  if (effectiveDrugClass !== "antibiotic") {
    if (
      pass1.must_finish_course ||
      pass1.scanResult.courseCompletion === "must_finish" ||
      hasAntibioticOrFinishWarning(allWarningText)
    ) {
      flags.push({
        code: "non_antibiotic_finish_course",
        severity: "critical",
        message: `Drug class is '${effectiveDrugClass}' (not an antibiotic), so 'must_finish_course' / antibiotic completion warnings are clinically invalid.`,
      });
    }
  }

  // Hard Clinical Guardrail 2: Handwritten indication (`Untuk:`) vs drug_class / medicineFunction mismatch
  if (inferredIndicationClasses.length > 0) {
    const reportedClass = matchedDrug ? matchedDrug.drugClass : pass1.drug_class;
    const functionClasses = inferFunctionTextClasses(pass1.scanResult.medicineFunction);

    const classMismatch =
      reportedClass !== "unknown" &&
      reportedClass !== "other" &&
      !inferredIndicationClasses.includes(reportedClass);

    const functionMismatch =
      functionClasses.length > 0 &&
      !functionClasses.some((fc) => inferredIndicationClasses.includes(fc));

    if (classMismatch || functionMismatch) {
      flags.push({
        code: "indication_drug_mismatch",
        severity: "critical",
        message: `Handwritten indication '${pass1.handwritten_indication}' expects [${inferredIndicationClasses.join(", ")}], which conflicts with extracted class '${reportedClass}' / core function '${pass1.scanResult.medicineFunction?.ms ?? ""}'.`,
      });
    }
  }

  // Hard Clinical Guardrail 3: Unchecked pre-printed warning checkboxes leaked into warnings
  const boxes = pass1.checkbox_states;
  if (
    boxes.complete_antibiotic_course === "unchecked" &&
    hasAntibioticOrFinishWarning(allWarningText) &&
    effectiveDrugClass !== "antibiotic"
  ) {
    flags.push({
      code: "unchecked_warning_included",
      severity: "critical",
      message: "Pre-printed antibiotic course checkbox is UNCHECKED, yet antibiotic completion text appeared in warnings.",
    });
  }
  if (
    boxes.drowsiness_avoid_alcohol === "unchecked" &&
    DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN.test(allWarningText)
  ) {
    flags.push({
      code: "unchecked_warning_included",
      severity: "critical",
      message: "Pre-printed drowsiness/alcohol checkbox is UNCHECKED, yet boilerplate text appeared in warnings.",
    });
  }
  if (
    boxes.gastric_pain_after_food === "unchecked" &&
    GASTRIC_BOILERPLATE_PATTERN.test(allWarningText)
  ) {
    flags.push({
      code: "unchecked_warning_included",
      severity: "critical",
      message: "Pre-printed gastric-pain checkbox is UNCHECKED, yet boilerplate text appeared in warnings.",
    });
  }

  // Guardrail 4: Low extraction confidence or review flag
  if (pass1.extraction_confidence < 0.75 || pass1.scanResult.needsReview) {
    flags.push({
      code: "low_extraction_confidence",
      severity: pass1.extraction_confidence < 0.58 || pass1.scanResult.needsReview ? "critical" : "warning",
      message: `Pass 1 extraction confidence is low (${pass1.extraction_confidence.toFixed(2)})${pass1.scanResult.reviewReason ? `: ${pass1.scanResult.reviewReason}` : "."}`,
    });
  }

  const hasCriticalFlags = flags.some((f) => f.severity === "critical");
  const shouldRunFactCheck =
    flags.length > 0 || pass1.extraction_confidence < 0.88 || pass1.scanResult.needsReview;

  return {
    isValid: flags.length === 0,
    hasCriticalFlags,
    matchedDrug,
    extractedStrengthRaw: parsed.rawStrength,
    strengthValid,
    effectiveDrugClass,
    inferredIndicationClasses,
    flags,
    candidateMatches,
    shouldRunFactCheck,
  };
}

/**
 * Merges Pass 2 Medical Label Auditor output with Pass 1 & Layer 2 deterministic
 * clinical guardrails, producing the final verified ScanResult for the UI.
 */
export function mergeAuditResponse(
  pass1Input: Pass1Extraction | ScanResult,
  preAuditReport: ValidationReport,
  rawPass2: unknown,
): ScanResult | undefined {
  if (!isObject(rawPass2)) {
    return undefined;
  }

  const pass1: Pass1Extraction =
    "scanResult" in pass1Input
      ? pass1Input
      : (normalizePass1Extraction(pass1Input) ?? {
          handwritten_indication: pass1Input.handwrittenIndication ?? null,
          raw_ocr_drug_name: pass1Input.rawOcrDrugName ?? pass1Input.medicineName,
          normalized_drug_name: pass1Input.medicineName,
          drug_class: pass1Input.drugClass ?? "unknown",
          dosage: pass1Input.dosageAmount,
          meal_rule: pass1Input.mealRelation,
          warnings: pass1Input.warnings,
          must_finish_course: pass1Input.courseCompletion === "must_finish",
          checkbox_states: {
            gastric_pain_after_food: "not_present",
            drowsiness_avoid_alcohol: "not_present",
            complete_antibiotic_course: "not_present",
          },
          extraction_confidence: pass1Input.confidence ?? 0.9,
          scanResult: pass1Input,
        });

  const hasAuditorEnvelope = "verified_data" in rawPass2 || "verification_status" in rawPass2;

  let rawStatus: VerificationStatus | undefined;
  let correctionsMade: string[] = [];
  let confidence: number;
  let verifiedPayload: unknown;

  if (hasAuditorEnvelope) {
    if (!isObject(rawPass2.verified_data)) {
      return undefined;
    }
    verifiedPayload = rawPass2.verified_data;
    rawStatus = verificationStatuses.find((s) => s === rawPass2.verification_status);
    if (!rawStatus) {
      return undefined;
    }
    const parsedConf = normalizeConfidence(rawPass2.confidence);
    if (parsedConf === undefined) {
      return undefined;
    }
    confidence = parsedConf;
    if (Array.isArray(rawPass2.corrections_made)) {
      correctionsMade = rawPass2.corrections_made
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim());
    }
  } else {
    // Direct ScanResult fallback (preserves compatibility with flat response mocks)
    verifiedPayload = rawPass2;
    const parsedConf = normalizeConfidence(rawPass2.confidence);
    confidence = parsedConf ?? pass1.extraction_confidence;
    rawStatus = rawPass2.needsReview === true ? "needs_review" : "verified";
  }

  // Ensure needsReview=true in Pass 2 verified_data never fails normalization just for missing reviewReason
  const payloadObj = verifiedPayload as Record<string, unknown>;
  const preparedPayload: Record<string, unknown> = { ...payloadObj };
  if (
    (preparedPayload.needsReview === true || rawStatus === "needs_review") &&
    (typeof preparedPayload.reviewReason !== "string" || preparedPayload.reviewReason.trim().length === 0)
  ) {
    preparedPayload.needsReview = true;
    preparedPayload.reviewReason =
      correctionsMade[0] ??
      preAuditReport.flags[0]?.message ??
      "Nama atau arahan ubat kurang jelas. Sila semak bersama ahli farmasi atau doktor.";
  }

  const normalized = normalizeScanResult(preparedPayload);
  if (!normalized) {
    return undefined;
  }

  // Run post-audit deterministic validation on Pass 2's verified_data
  const rawAuditedClass =
    typeof payloadObj.drug_class === "string" || typeof payloadObj.drugClass === "string"
      ? normalizeDrugClass(payloadObj.drug_class ?? payloadObj.drugClass)
      : undefined;
  const auditedSearch = findDrugCandidates(normalized.medicineName, pass1.handwritten_indication);
  const auditedDrug = auditedSearch.exactEntry;
  let canonicalMedicineName = normalized.medicineName.trim();
  if (
    auditedDrug &&
    auditedSearch.parsed.numericValue !== null &&
    auditedSearch.parsed.unit === null
  ) {
    const sc = evaluateStrengthAgainstEntry(auditedSearch.parsed, auditedDrug);
    if (sc.exactValid && sc.suggestedStrength) {
      canonicalMedicineName = `${auditedDrug.canonicalName} ${sc.suggestedStrength}`;
    }
  }
  const effectiveClass: DrugClass = auditedDrug
    ? auditedDrug.drugClass
    : rawAuditedClass && rawAuditedClass !== "unknown"
      ? rawAuditedClass
      : preAuditReport.matchedDrug
        ? preAuditReport.matchedDrug.drugClass
        : "unknown";

  let warnings = normalized.warnings;
  let warningTranslations = normalized.warningTranslations
    ? { ...normalized.warningTranslations }
    : undefined;
  let courseCompletion: CourseCompletion =
    normalized.courseCompletion ??
    (normalized.frequencyPerDay === 0 || normalized.timingSlots.includes("as_needed")
      ? "as_needed"
      : "follow_doctor");

  const NO_OP_AUDIT_NOTE =
    /\bno change\b|\bunchanged\b|\bfrom\s+['"]?([^'"]+)['"]?\s+to\s+['"]?\1['"]?(?:\s|\.|,|$)/i;
  const auditNotes = correctionsMade.filter((note) => !NO_OP_AUDIT_NOTE.test(note));
  const hadExplicitAuditorNotes = auditNotes.length > 0;
  const pushNoteOnce = (note: string) => {
    if (!auditNotes.some((existing) => existing.toLowerCase() === note.toLowerCase())) {
      auditNotes.push(note);
    }
  };

  const auditedCheckboxes = isObject(payloadObj.checkbox_states)
    ? normalizeCheckboxStates(payloadObj.checkbox_states)
    : pass1.checkbox_states;

  // Defense-in-depth Rule 1: Genuine antibiotics MUST keep must_finish when indicated
  const pass2MustFinish =
    payloadObj.must_finish_course === true || normalized.courseCompletion === "must_finish";
  if (effectiveClass === "antibiotic") {
    if (pass2MustFinish || pass1.must_finish_course) {
      courseCompletion = "must_finish";
    }
  } else {
    // Defense-in-depth Rule 2: Non-antibiotics must NEVER carry must_finish or antibiotic warnings
    if (courseCompletion === "must_finish" || payloadObj.must_finish_course === true) {
      courseCompletion =
        normalized.frequencyPerDay === 0 || normalized.timingSlots.includes("as_needed")
          ? "as_needed"
          : "follow_doctor";
      pushNoteOnce(
        "Dibuang arahan 'wajib habiskan semua ubat' kerana ubat ini bukan antibiotik.",
      );
    }

    const combinedWarnings = [
      warnings,
      ...(warningTranslations ? Object.values(warningTranslations) : []),
    ].join("\n");
    if (hasAntibioticOrFinishWarning(combinedWarnings)) {
      warnings = stripAntibioticLines(warnings);
      if (warningTranslations) {
        warningTranslations = {
          ...(warningTranslations.en !== undefined ? { en: stripAntibioticLines(warningTranslations.en) } : {}),
          ms: stripAntibioticLines(warningTranslations.ms),
          zh: stripAntibioticLines(warningTranslations.zh),
          yue: stripAntibioticLines(warningTranslations.yue),
          ta: stripAntibioticLines(warningTranslations.ta),
        };
      }
      pushNoteOnce(
        "Dibuang amaran antibiotik daripada kotak semak pra-cetak yang tidak ditandakan.",
      );
    }
  }

  // Defense-in-depth Rule 3: Strip pre-printed boilerplate lines whose [ ] box is confirmed UNCHECKED
  if (auditedCheckboxes.drowsiness_avoid_alcohol === "unchecked") {
    const combined = [warnings, ...(warningTranslations ? Object.values(warningTranslations) : [])].join("\n");
    if (DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN.test(combined)) {
      warnings = stripMatchingLines(warnings, DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN);
      if (warningTranslations) {
        warningTranslations = {
          ...(warningTranslations.en !== undefined
            ? { en: stripMatchingLines(warningTranslations.en, DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN) }
            : {}),
          ms: stripMatchingLines(warningTranslations.ms, DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN),
          zh: stripMatchingLines(warningTranslations.zh, DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN),
          yue: stripMatchingLines(warningTranslations.yue, DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN),
          ta: stripMatchingLines(warningTranslations.ta, DROWSINESS_ALCOHOL_BOILERPLATE_PATTERN),
        };
      }
      pushNoteOnce(
        "Dibuang amaran mengantuk/alkohol pra-cetak kerana kotak semak [ ] tidak ditandakan.",
      );
    }
  }

  if (auditedCheckboxes.gastric_pain_after_food === "unchecked") {
    const combined = [warnings, ...(warningTranslations ? Object.values(warningTranslations) : [])].join("\n");
    if (GASTRIC_BOILERPLATE_PATTERN.test(combined)) {
      warnings = stripMatchingLines(warnings, GASTRIC_BOILERPLATE_PATTERN);
      if (warningTranslations) {
        warningTranslations = {
          ...(warningTranslations.en !== undefined
            ? { en: stripMatchingLines(warningTranslations.en, GASTRIC_BOILERPLATE_PATTERN) }
            : {}),
          ms: stripMatchingLines(warningTranslations.ms, GASTRIC_BOILERPLATE_PATTERN),
          zh: stripMatchingLines(warningTranslations.zh, GASTRIC_BOILERPLATE_PATTERN),
          yue: stripMatchingLines(warningTranslations.yue, GASTRIC_BOILERPLATE_PATTERN),
          ta: stripMatchingLines(warningTranslations.ta, GASTRIC_BOILERPLATE_PATTERN),
        };
      }
      pushNoteOnce(
        "Dibuang amaran sakit perut pra-cetak kerana kotak semak [ ] tidak ditandakan.",
      );
    }
  }

  // Ensure primary `warnings` string uses localized Malay when `warningTranslations.ms` is present
  if (warningTranslations) {
    if (!warnings.trim() && !warningTranslations.ms.trim()) {
      warnings = "";
    } else if (warningTranslations.ms.trim()) {
      warnings = warningTranslations.ms;
    }
  }

  // Re-evaluate post-audit clinical safety invariants
  const postAuditReport = validateExtraction({
    handwritten_indication: pass1.handwritten_indication,
    raw_ocr_drug_name: normalized.medicineName,
    normalized_drug_name: normalized.medicineName,
    drug_class: effectiveClass,
    dosage: normalized.dosageAmount,
    meal_rule: normalized.mealRelation,
    warnings,
    must_finish_course: courseCompletion === "must_finish",
    checkbox_states: {
      gastric_pain_after_food: "not_present",
      drowsiness_avoid_alcohol: "not_present",
      complete_antibiotic_course: effectiveClass === "antibiotic" ? "checked" : "not_present",
    },
    extraction_confidence: confidence,
    scanResult: {
      ...normalized,
      warnings,
      ...(warningTranslations ? { warningTranslations } : {}),
      courseCompletion,
    },
  });

  const unresolvedCritical = postAuditReport.flags.filter(
    (flag) =>
      flag.code === "invalid_strength" ||
      flag.code === "suspected_decimal_drop" ||
      flag.code === "indication_drug_mismatch" ||
      (flag.code === "unknown_drug_name" && flag.severity === "critical" && confidence < 0.9),
  );

  const illegibleName =
    !normalized.medicineName.trim() ||
    /^(?:\?+|unclear|unknown|tidak\s+jelas|tidak\s+pasti|illegible)$/i.test(
      normalized.medicineName.trim(),
    );

  // Detect substantive corrections between Pass 1 and final verified data when Pass 2 omitted notes
  const normKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const hasFieldDiff =
    normKey(pass1.scanResult.medicineName) !== normKey(normalized.medicineName) ||
    (pass1.scanResult.courseCompletion === "must_finish" && courseCompletion !== "must_finish") ||
    normKey(pass1.scanResult.warnings) !== normKey(warnings) ||
    normKey(pass1.scanResult.dosageAmount) !== normKey(normalized.dosageAmount) ||
    pass1.scanResult.mealRelation !== normalized.mealRelation ||
    Boolean(
      pass1.scanResult.medicineFunction?.ms &&
        normalized.medicineFunction?.ms &&
        normKey(pass1.scanResult.medicineFunction.ms) !== normKey(normalized.medicineFunction.ms),
    );

  if (!hadExplicitAuditorNotes) {
    if (normKey(pass1.scanResult.medicineName) !== normKey(normalized.medicineName)) {
      pushNoteOnce(
        `Nama & kekuatan ubat disemak daripada "${pass1.raw_ocr_drug_name}" kepada "${normalized.medicineName}".`,
      );
    }
    if (
      pass1.scanResult.courseCompletion === "must_finish" &&
      courseCompletion !== "must_finish"
    ) {
      pushNoteOnce("Status kursus ubat dikemas kini (bukan kursus antibiotik wajib habis).");
    }
    if (normKey(pass1.scanResult.warnings) !== normKey(warnings)) {
      pushNoteOnce(
        !warnings.trim()
          ? "Amaran pra-cetak yang tidak ditandakan pada sampul ubat telah dikecualikan."
          : "Amaran keselamatan dikemas kini mengikut tanda sebenar pada label.",
      );
    }
    if (normKey(pass1.scanResult.dosageAmount) !== normKey(normalized.dosageAmount)) {
      pushNoteOnce(`Dos ubat disemak kepada "${normalized.dosageAmount}".`);
    }
    if (pass1.scanResult.mealRelation !== normalized.mealRelation) {
      pushNoteOnce("Peraturan waktu makan dikemas kini mengikut tanda pada sampul ubat.");
    }
    if (
      pass1.scanResult.medicineFunction?.ms &&
      normalized.medicineFunction?.ms &&
      normKey(pass1.scanResult.medicineFunction.ms) !== normKey(normalized.medicineFunction.ms)
    ) {
      pushNoteOnce("Kegunaan utama dikemas kini selaras dengan ubat & indikasi label.");
    }
  }

  let finalStatus: VerificationStatus;
  let needsReview = normalized.needsReview;
  let reviewReason = normalized.reviewReason;

  if (
    rawStatus === "needs_review" ||
    needsReview ||
    confidence < 0.7 ||
    illegibleName ||
    unresolvedCritical.length > 0
  ) {
    finalStatus = "needs_review";
    needsReview = true;
    if (!reviewReason || !reviewReason.trim()) {
      reviewReason =
        unresolvedCritical[0]?.message ??
        "Tulisan pada label ubat kurang jelas. Sila semak nama dan dos ubat bersama ahli farmasi atau doktor.";
    }
  } else if (rawStatus === "corrected" || auditNotes.length > 0 || hasFieldDiff) {
    finalStatus = "corrected";
    needsReview = false;
    reviewReason = null;
  } else {
    finalStatus = "verified";
    needsReview = false;
    reviewReason = null;
  }

  return {
    ...normalized,
    medicineName: canonicalMedicineName,
    warnings,
    ...(warningTranslations ? { warningTranslations } : {}),
    courseCompletion,
    needsReview,
    reviewReason,
    verificationStatus: finalStatus,
    correctionsMade: auditNotes,
    confidence,
    handwrittenIndication: pass1.handwritten_indication,
    rawOcrDrugName: pass1.raw_ocr_drug_name,
    ...(effectiveClass !== "unknown" ? { drugClass: effectiveClass } : {}),
  };
}
