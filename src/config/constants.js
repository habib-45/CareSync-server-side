export const ROLES = ["patient", "operator", "admin"];

export const HOSPITAL = {
  name: "Fouad Al-Khateeb Hospital",
  shortName: "FAKH",
  city: "Cox's Bazar",
  address: "Hospital Road, Kolatoli, Cox's Bazar 4700, Bangladesh",
  affiliation: "Fouad Al-Khateeb Hospital, Cox's Bazar",
  hotline: "+880 341 523 100",
  emergency: "+880 341 523 999",
  email: "care@caresynchealth.com",
  supportEmail: "support@caresynchealth.com",
  mapEmbedUrl:
    "https://www.google.com/maps?q=Cox%27s+Bazar%2C+Bangladesh&output=embed",
};

export const DEPARTMENTS = [
  {
    slug: "cardiology",
    name: "Cardiology",
    tagline: "Heart & vascular care",
    description:
      "Preventive heart checks, hypertension and cholesterol management, arrhythmia and post-cardiac-event follow-up.",
    conditions: ["Chest discomfort", "High blood pressure", "Palpitations", "High cholesterol"],
  },
  {
    slug: "neurology",
    name: "Neurology",
    tagline: "Brain, spine & nerves",
    description:
      "Evaluation of headache and migraine, stroke risk, seizure disorders, neuropathy and memory concerns.",
    conditions: ["Migraine", "Seizures", "Stroke risk", "Numbness or tremor"],
  },
  {
    slug: "pediatrics",
    name: "Pediatrics",
    tagline: "Child & adolescent health",
    description:
      "Newborn and child wellness visits, immunization guidance, pediatric infections, asthma and growth monitoring.",
    conditions: ["Child fever", "Growth & nutrition", "Childhood asthma", "Immunization"],
  },
  {
    slug: "dermatology",
    name: "Dermatology",
    tagline: "Skin, hair & nails",
    description:
      "Evidence-based care for acne, eczema, psoriasis, hair fall, pigmentation and chronic skin allergies.",
    conditions: ["Acne", "Eczema", "Hair fall", "Skin allergy"],
  },
  {
    slug: "orthopedics",
    name: "Orthopedics",
    tagline: "Bones, joints & mobility",
    description:
      "Joint pain, sports injuries, fracture follow-up, osteoporosis and rehabilitation planning for all ages.",
    conditions: ["Knee pain", "Back pain", "Sports injury", "Fracture follow-up"],
  },
  {
    slug: "general-medicine",
    name: "General Medicine",
    tagline: "Everyday & preventive care",
    description:
      "Fever, diabetes, respiratory infections, routine health screening and whole-person primary care.",
    conditions: ["Fever & infection", "Diabetes", "Respiratory illness", "Health screening"],
  },
];

export const DEPARTMENT_SLUGS = DEPARTMENTS.map((d) => d.slug);

export const PARTNER_CENTERS = [
  {
    id: "fakh",
    name: "Fouad Al-Khateeb Hospital",
    type: "Flagship Hospital Partner",
    address: "Hospital Road, Kolatoli, Cox's Bazar 4700",
    phone: "+880 341 523 100",
    hours: "Outpatient: 8:00 AM – 10:00 PM · Emergency: 24/7",
    services: ["Specialist OPD", "24/7 Emergency", "In-patient care", "Telehealth studio"],
    primary: true,
  },
  {
    id: "bay-imaging",
    name: "Bay Imaging & Diagnostics",
    type: "Diagnostic Partner",
    address: "Main Road, Jhilwanja, Cox's Bazar",
    phone: "+880 341 523 220",
    hours: "Daily: 7:30 AM – 9:00 PM",
    services: ["Digital X-ray", "Ultrasound", "ECG & ECHO", "Pathology lab"],
    primary: false,
  },
  {
    id: "kolatoli-pharmacy",
    name: "Kolatoli Care Pharmacy",
    type: "Pharmacy Partner",
    address: "Hotel Motel Zone, Kolatoli, Cox's Bazar",
    phone: "+880 341 523 330",
    hours: "Open 24 hours",
    services: ["Prescription dispensing", "Home delivery", "Chronic care refills"],
    primary: false,
  },
  {
    id: "caresync-telehealth",
    name: "CareSync Telehealth Studio",
    type: "Digital Care Partner",
    address: "Inside Fouad Al-Khateeb Hospital, Cox's Bazar",
    phone: "+880 1710 445 500",
    hours: "Daily: 8:00 AM – 11:00 PM",
    services: ["Secure video consultations", "E-prescriptions", "Follow-up care"],
    primary: false,
  },
];

export const APPOINTMENT_STATUSES = [
  "pending",
  "confirmed",
  "in-progress",
  "completed",
  "cancelled",
];

export const SLOT_MODES = ["In-Person", "Online"];
