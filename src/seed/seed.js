/**
 * CareSync seed — realistic demonstration data for
 * Fouad Al-Khateeb Hospital, Cox's Bazar.
 *
 * Run with: npm run seed   (requires MongoDB at MONGODB_URI)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { HOSPITAL } from "../config/constants.js";
import { Appointment } from "../models/Appointment.js";
import { ContactTicket } from "../models/ContactTicket.js";
import { Doctor } from "../models/Doctor.js";
import { Payment } from "../models/Payment.js";
import { Review } from "../models/Review.js";
import { Slot } from "../models/Slot.js";
import { User } from "../models/User.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const credentialsDir = path.resolve(__dirname, "..", "..", "public", "credentials");
fs.mkdirSync(credentialsDir, { recursive: true });

const pad = (n) => String(n).padStart(2, "0");
function dateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function pastMoment(daysAgo, hour = 10, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d;
}
function addMinutes(hhmm, minutes) {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
}

const escapeXml = (value) =>
  String(value).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));

function generateCredentialFile(doc) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="640" viewBox="0 0 900 640">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f6faf7"/><stop offset="1" stop-color="#e6f2ec"/>
    </linearGradient>
  </defs>
  <rect width="900" height="640" fill="url(#bg)"/>
  <rect x="26" y="26" width="848" height="588" rx="18" fill="#ffffff" stroke="#0f4c45" stroke-width="3"/>
  <rect x="40" y="40" width="820" height="560" rx="12" fill="none" stroke="#9cc7b8" stroke-width="1.5" stroke-dasharray="6 5"/>
  <circle cx="450" cy="106" r="34" fill="#0f4c45"/>
  <path d="M450 86v40M430 106h40" stroke="#c7f0dd" stroke-width="8" stroke-linecap="round"/>
  <text x="450" y="172" text-anchor="middle" font-family="Georgia, serif" font-size="25" font-weight="700" fill="#0f3d38">Bangladesh Medical &amp; Dental Council</text>
  <text x="450" y="198" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" letter-spacing="3" fill="#5b7a73">SPECIALIST CREDENTIAL RECORD · DEMONSTRATION COPY</text>
  <line x1="180" y1="220" x2="720" y2="220" stroke="#d5e5df"/>
  <text x="450" y="260" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="#5b7a73">This sample record is presented for</text>
  <text x="450" y="304" text-anchor="middle" font-family="Georgia, serif" font-size="38" font-weight="700" fill="#0f3d38">Dr. ${escapeXml(doc.name)}</text>
  <text x="450" y="334" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" fill="#315a53">${escapeXml(doc.designation)} · ${escapeXml(doc.departmentName)}</text>
  <g font-family="Arial, sans-serif" font-size="14" fill="#173b36">
    <rect x="180" y="368" width="540" height="46" rx="10" fill="#f2f8f5"/>
    <text x="204" y="396" fill="#5b7a73">Registration No.</text>
    <text x="696" y="396" text-anchor="end" font-weight="700">${escapeXml(doc.registrationNumber)}</text>
    <rect x="180" y="424" width="540" height="46" rx="10" fill="#f2f8f5"/>
    <text x="204" y="452" fill="#5b7a73">Issuing Authority</text>
    <text x="696" y="452" text-anchor="end" font-weight="700">${escapeXml(doc.licenseIssuedBy)}</text>
    <rect x="180" y="480" width="540" height="46" rx="10" fill="#f2f8f5"/>
    <text x="204" y="508" fill="#5b7a73">Experience</text>
    <text x="696" y="508" text-anchor="end" font-weight="700">${doc.experienceYears} years · ${escapeXml(doc.departmentName)}</text>
  </g>
  <text x="450" y="566" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" fill="#8a9c97">Demonstration document generated for the CareSync academic project. Not an official BMDC certificate.</text>
</svg>`;
  fs.writeFileSync(path.join(credentialsDir, `${doc.slug}.svg`), svg, "utf8");
}

const DOCTOR_SEED = [
  {
    slug: "arif-rahman",
    name: "Arifur Rahman",
    email: "dr.arif@caresync.com",
    password: "Doctor@123",
    department: "cardiology",
    designation: "Consultant Interventional Cardiologist",
    qualifications: ["MBBS (Dhaka Medical College)", "FCPS (Cardiology)", "MD (Cardiology)", "Fellowship in Interventional Cardiology"],
    experienceYears: 16,
    consultationFee: 1500,
    followUpFee: 800,
    registrationNumber: "BMDC A-48211",
    room: "Cardiology OPD, Room 204",
    avatar: "/images/doctors/arif-rahman.jpg",
    phone: "+880 1711 220 301",
    featured: true,
    conditionsTreated: ["Chest pain & angina", "High blood pressure", "Coronary artery disease", "High cholesterol", "Palpitations"],
    bio: "Dr. Arifur Rahman is a consultant interventional cardiologist with 16 years of clinical experience, including advanced training in coronary angiography and angioplasty. He leads the preventive cardiology clinic at Fouad Al-Khateeb Hospital, Cox's Bazar, with a special focus on hypertension, cholesterol disorders and helping patients recover confidently after a cardiac event. Patients value his clear explanations and practical, evidence-based treatment plans.",
    ratingPattern: [5, 5, 5, 5, 4, 5, 5, 5],
  },
  {
    slug: "nusrat-jahan",
    name: "Nusrat Jahan",
    email: "dr.nusrat@caresync.com",
    password: "Doctor@123",
    department: "cardiology",
    designation: "Consultant Cardiologist — Women's Heart Health",
    qualifications: ["MBBS (Chittagong Medical College)", "FCPS (Cardiology)", "Diploma in Echocardiography"],
    experienceYears: 11,
    consultationFee: 1200,
    followUpFee: 700,
    registrationNumber: "BMDC A-56184",
    room: "Cardiology OPD, Room 206",
    avatar: "/images/doctors/nusrat-jahan.jpg",
    phone: "+880 1711 220 302",
    featured: false,
    conditionsTreated: ["Women's heart health", "Hypertension", "Palpitations", "Heart failure follow-up", "Echocardiography review"],
    bio: "Dr. Nusrat Jahan is a consultant cardiologist dedicated to women's cardiovascular health, with 11 years of experience in echocardiography and preventive heart care. She has a particular interest in recognising atypical heart symptoms in women and in long-term blood pressure control. Her consultations combine careful clinical assessment with a heart-healthy lifestyle plan tailored to each patient's routine.",
    ratingPattern: [5, 4, 5, 5, 4, 5, 5, 5],
  },
  {
    slug: "tanvir-ahmed",
    name: "Tanvir Ahmed",
    email: "dr.tanvir@caresync.com",
    password: "Doctor@123",
    department: "neurology",
    designation: "Consultant Neurologist & Stroke Specialist",
    qualifications: ["MBBS (BSMMU)", "FCPS (Neurology)", "Fellowship in Stroke Medicine"],
    experienceYears: 14,
    consultationFee: 1400,
    followUpFee: 800,
    registrationNumber: "BMDC A-50329",
    room: "Neurology OPD, Room 308",
    avatar: "/images/doctors/tanvir-ahmed.jpg",
    phone: "+880 1711 220 303",
    featured: true,
    conditionsTreated: ["Migraine & chronic headache", "Stroke & TIA", "Epilepsy & seizures", "Neuropathy", "Tremor & movement disorders"],
    bio: "Dr. Tanvir Ahmed is a consultant neurologist and stroke specialist with 14 years of experience across stroke units and general neurology clinics. He focuses on early stroke recognition, migraine management and epilepsy care, using a structured diagnostic approach and clear patient education. He also runs a weekly neuropathy clinic for patients with diabetes-related nerve symptoms.",
    ratingPattern: [5, 5, 5, 5, 5, 4, 5, 5],
  },
  {
    slug: "farhana-yasmin",
    name: "Farhana Yasmin",
    email: "dr.farhana@caresync.com",
    password: "Doctor@123",
    department: "neurology",
    designation: "Consultant Neurologist — Headache & Epilepsy",
    qualifications: ["MBBS (Sir Salimullah Medical College)", "MD (Neurology)", "FCPS (Medicine)"],
    experienceYears: 9,
    consultationFee: 1100,
    followUpFee: 650,
    registrationNumber: "BMDC A-62917",
    room: "Neurology OPD, Room 310",
    avatar: "/images/doctors/farhana-yasmin.jpg",
    phone: "+880 1711 220 304",
    featured: false,
    conditionsTreated: ["Migraine", "Tension headache", "Epilepsy", "Dizziness & vertigo", "Memory concerns"],
    bio: "Dr. Farhana Yasmin is a consultant neurologist with 9 years of experience in headache disorders and epilepsy. She takes time to understand triggers, medication overuse and sleep patterns before building an individualised treatment plan. Her calm, structured consultations are especially helpful for patients living with recurrent headaches or newly diagnosed seizures.",
    ratingPattern: [5, 4, 5, 4, 5, 4, 5, 5],
  },
  {
    slug: "sadia-islam",
    name: "Sadia Islam",
    email: "dr.sadia@caresync.com",
    password: "Doctor@123",
    department: "pediatrics",
    designation: "Consultant Pediatrician & Child Development Specialist",
    qualifications: ["MBBS (Chittagong Medical College)", "FCPS (Pediatrics)", "Training in Child Development & Behaviour"],
    experienceYears: 12,
    consultationFee: 1000,
    followUpFee: 600,
    registrationNumber: "BMDC A-52310",
    room: "Pediatrics OPD, Room 112",
    avatar: "/images/doctors/sadia-islam.jpg",
    phone: "+880 1711 220 305",
    featured: true,
    conditionsTreated: ["Child fever & infections", "Growth & nutrition", "Childhood asthma", "Immunization guidance", "Development & behaviour"],
    bio: "Dr. Sadia Islam is a consultant pediatrician with 12 years of experience caring for newborns, children and adolescents across Cox's Bazar. She combines evidence-based treatment with practical feeding, sleep and developmental guidance for parents. Her gentle approach helps children feel at ease and gives families a clear plan for home care and follow-up.",
    ratingPattern: [5, 5, 5, 5, 5, 5, 4, 5],
  },
  {
    slug: "mahmudul-hasan",
    name: "Mahmudul Hasan",
    email: "dr.mahmudul@caresync.com",
    password: "Doctor@123",
    department: "pediatrics",
    designation: "Consultant Pediatrician — Neonatal & Child Health",
    qualifications: ["MBBS (Dhaka Medical College)", "FCPS (Pediatrics)", "Neonatal Resuscitation Program Certified"],
    experienceYears: 10,
    consultationFee: 900,
    followUpFee: 550,
    registrationNumber: "BMDC A-58402",
    room: "Pediatrics OPD, Room 114",
    avatar: "/images/doctors/mahmudul-hasan.jpg",
    phone: "+880 1711 220 306",
    featured: false,
    conditionsTreated: ["Newborn care", "Childhood respiratory illness", "Diarrhoea & dehydration", "Child nutrition", "Vaccination"],
    bio: "Dr. Mahmudul Hasan is a consultant pediatrician with 10 years of experience in newborn and child health. He manages common childhood infections, feeding difficulties, poor weight gain and immunization schedules with a family-centred approach. Parents appreciate his patient counselling and his focus on safe, judicious use of antibiotics.",
    ratingPattern: [5, 4, 5, 5, 5, 5, 4, 5],
  },
  {
    slug: "maliha-rahman",
    name: "Maliha Rahman",
    email: "dr.maliha@caresync.com",
    password: "Doctor@123",
    department: "dermatology",
    designation: "Consultant Dermatologist & Skin Health Specialist",
    qualifications: ["MBBS (Bangladesh Medical College)", "MD (Dermatology & Venereology)", "Diploma in Aesthetic Dermatology"],
    experienceYears: 8,
    consultationFee: 1000,
    followUpFee: 600,
    registrationNumber: "BMDC A-60113",
    room: "Dermatology OPD, Room 218",
    avatar: "/images/doctors/maliha-rahman.jpg",
    phone: "+880 1711 220 307",
    featured: true,
    conditionsTreated: ["Acne & scarring", "Eczema & dermatitis", "Psoriasis", "Hair fall", "Pigmentation & melasma"],
    bio: "Dr. Maliha Rahman is a consultant dermatologist with 8 years of experience treating skin, hair and nail conditions across all age groups. She is known for pragmatic acne and eczema plans that fit humid coastal weather and for explaining which cosmetic creams are genuinely useful. Her clinic offers medical dermatology with a conservative, skin-barrier-first approach.",
    ratingPattern: [5, 5, 4, 5, 5, 5, 4, 5],
  },
  {
    slug: "imran-hossain",
    name: "Imran Hossain",
    email: "dr.imran@caresync.com",
    password: "Doctor@123",
    department: "dermatology",
    designation: "Consultant Dermatologist — Skin Allergy & Hair",
    qualifications: ["MBBS (Chittagong Medical College)", "FCPS (Dermatology)", "Fellowship in Trichology"],
    experienceYears: 9,
    consultationFee: 900,
    followUpFee: 550,
    registrationNumber: "BMDC A-57761",
    room: "Dermatology OPD, Room 220",
    avatar: "/images/doctors/imran-hossain.jpg",
    phone: "+880 1711 220 308",
    featured: false,
    conditionsTreated: ["Chronic urticaria", "Skin allergy", "Hair loss", "Fungal infections", "Warts & moles"],
    bio: "Dr. Imran Hossain is a consultant dermatologist with 9 years of experience and subspecialty training in hair disorders. He treats chronic hives, contact dermatitis, fungal infections and patterned hair loss, with an emphasis on identifying underlying triggers. He also performs minor dermatologic procedures and mole assessments at Fouad Al-Khateeb Hospital.",
    ratingPattern: [5, 4, 5, 4, 4, 5, 4, 5],
  },
  {
    slug: "kamrul-hasan",
    name: "Kamrul Hasan",
    email: "dr.kamrul@caresync.com",
    password: "Doctor@123",
    department: "orthopedics",
    designation: "Consultant Orthopedic Surgeon — Joint Replacement",
    qualifications: ["MBBS (Rajshahi Medical College)", "MS (Orthopedics)", "Fellowship in Arthroplasty"],
    experienceYears: 15,
    consultationFee: 1300,
    followUpFee: 750,
    registrationNumber: "BMDC A-49087",
    room: "Orthopedics OPD, Room 240",
    avatar: "/images/doctors/kamrul-hasan.jpg",
    phone: "+880 1711 220 309",
    featured: true,
    conditionsTreated: ["Knee osteoarthritis", "Hip pain", "Fracture follow-up", "Back & neck pain", "Joint replacement counselling"],
    bio: "Dr. Kamrul Hasan is a consultant orthopedic surgeon with 15 years of experience in joint replacement and trauma care. He evaluates knee, hip and shoulder problems with a conservative-first philosophy, recommending surgery only when it clearly improves function and quality of life. His post-operative rehabilitation plans help patients return to daily activity safely.",
    ratingPattern: [5, 5, 5, 4, 5, 5, 5, 5],
  },
  {
    slug: "sharmin-akhtar",
    name: "Sharmin Akhtar",
    email: "dr.sharmin@caresync.com",
    password: "Doctor@123",
    department: "orthopedics",
    designation: "Consultant Orthopedic Surgeon — Spine & Sports Injury",
    qualifications: ["MBBS (BSMMU)", "MS (Orthopedics)", "Diploma in Sports Medicine"],
    experienceYears: 10,
    consultationFee: 1200,
    followUpFee: 700,
    registrationNumber: "BMDC A-59206",
    room: "Orthopedics OPD, Room 242",
    avatar: "/images/doctors/sharmin-akhtar.jpg",
    phone: "+880 1711 220 310",
    featured: false,
    conditionsTreated: ["Sports injuries", "Ligament & meniscus injury", "Sciatica", "Postural back pain", "Osteoporosis"],
    bio: "Dr. Sharmin Akhtar is a consultant orthopedic surgeon with 10 years of experience in sports injuries and spine-related pain. She works with athletes, beach-side workers and office professionals to restore mobility through accurate diagnosis, targeted physiotherapy and, where needed, minimally invasive surgery. Her consultations include practical ergonomic and exercise advice.",
    ratingPattern: [5, 4, 5, 5, 4, 5, 5, 5],
  },
  {
    slug: "rakibul-islam",
    name: "Rakibul Islam",
    email: "dr.rakib@caresync.com",
    password: "Doctor@123",
    department: "general-medicine",
    designation: "Consultant Physician & Diabetes Specialist",
    qualifications: ["MBBS (Dhaka Medical College)", "FCPS (Medicine)", "MD (Internal Medicine)", "Certified Diabetes Educator"],
    experienceYears: 13,
    consultationFee: 800,
    followUpFee: 500,
    registrationNumber: "BMDC A-51442",
    room: "Medicine OPD, Room 106",
    avatar: "/images/doctors/rakibul-islam.jpg",
    phone: "+880 1711 220 311",
    featured: true,
    conditionsTreated: ["Diabetes & prediabetes", "Fever & infections", "Respiratory illness", "Health screening", "Thyroid disorders"],
    bio: "Dr. Rakibul Islam is a consultant physician with 13 years of experience in internal medicine and diabetes care. He manages acute infections, hypertension, thyroid disease and complex chronic conditions, and leads the hospital's diabetes education clinic. His first consultation always includes a whole-person review of medicines, diet, sleep and family history.",
    ratingPattern: [5, 5, 4, 5, 5, 5, 5, 5],
  },
  {
    slug: "tania-sultana",
    name: "Tania Sultana",
    email: "dr.tania@caresync.com",
    password: "Doctor@123",
    department: "general-medicine",
    designation: "Consultant Physician — Internal & Preventive Medicine",
    qualifications: ["MBBS (Shaheed Suhrawardy Medical College)", "MD (Internal Medicine)", "Diploma in Public Health"],
    experienceYears: 7,
    consultationFee: 700,
    followUpFee: 450,
    registrationNumber: "BMDC A-64730",
    room: "Medicine OPD, Room 108",
    avatar: "/images/doctors/tania-sultana.jpg",
    phone: "+880 1711 220 312",
    featured: false,
    conditionsTreated: ["General check-up", "Anaemia & fatigue", "Urinary tract infection", "Stomach & bowel complaints", "Preventive health"],
    bio: "Dr. Tania Sultana is a consultant physician with 7 years of experience in internal and preventive medicine. She supports patients with unexplained fatigue, recurrent stomach upset, urinary infections and routine health screening. Her approach is thorough but conservative, with a strong focus on lifestyle prevention and medication safety.",
    ratingPattern: [5, 4, 5, 5, 4, 5, 5, 4],
  },
  {
    slug: "nafisa-karim",
    name: "Nafisa Karim",
    email: "dr.nafisa@caresync.com",
    password: "Doctor@123",
    department: "dermatology",
    designation: "Consultant Dermatologist",
    qualifications: ["MBBS (Chittagong Medical College)", "MD (Dermatology)"],
    experienceYears: 6,
    consultationFee: 900,
    followUpFee: 550,
    registrationNumber: "BMDC A-71902",
    room: "Dermatology OPD, Room 222",
    avatar: "/images/doctors/nafisa-karim.jpg",
    phone: "+880 1711 220 313",
    pending: true,
    conditionsTreated: ["Acne", "Eczema", "Hair fall", "Skin infections"],
    bio: "Dr. Nafisa Karim has six years of experience in general dermatology with a special interest in acne and pigmentary disorders. She is applying to join the CareSync specialist panel at Fouad Al-Khateeb Hospital.",
  },
  {
    slug: "sajid-mahmud",
    name: "Sajid Mahmud",
    email: "dr.sajid@caresync.com",
    password: "Doctor@123",
    department: "orthopedics",
    designation: "Consultant Orthopedic Surgeon",
    qualifications: ["MBBS (Dhaka Medical College)", "MS (Orthopedics)"],
    experienceYears: 8,
    consultationFee: 1100,
    followUpFee: 650,
    registrationNumber: "BMDC A-68344",
    room: "Orthopedics OPD, Room 244",
    avatar: "/images/doctors/sajid-mahmud.jpg",
    phone: "+880 1711 220 314",
    pending: true,
    conditionsTreated: ["Fracture care", "Knee pain", "Back pain", "Sports injury"],
    bio: "Dr. Sajid Mahmud has eight years of experience in trauma and general orthopedics, with training in fracture fixation and sports rehabilitation. He is applying for verification on CareSync.",
  },
];

const PATIENT_SEED = [
  {
    email: "patient@caresync.com",
    password: "Patient@123",
    name: "Farhan Chowdhury",
    phone: "+880 1712 345 678",
    age: 38,
    gender: "male",
    address: "House 12, Lane 3, Kolatoli, Cox's Bazar",
    bio: "School teacher in Cox's Bazar. Managing blood pressure and keeping up with regular health checks through CareSync.",
  },
  {
    email: "rokeya@caresync.com",
    password: "Patient@123",
    name: "Rokeya Begum",
    phone: "+880 1811 223 344",
    age: 59,
    gender: "female",
    address: "Baharchhara, Cox's Bazar Sadar",
    bio: "",
  },
  {
    email: "sabbir@caresync.com",
    password: "Patient@123",
    name: "Sabbir Ahmed",
    phone: "+880 1811 223 355",
    age: 46,
    gender: "male",
    address: "Jhilwanja, Cox's Bazar",
    bio: "",
  },
  {
    email: "jannatul@caresync.com",
    password: "Patient@123",
    name: "Jannatul Ferdous",
    phone: "+880 1811 223 366",
    age: 31,
    gender: "female",
    address: "Kolatoli, Cox's Bazar",
    bio: "",
  },
  {
    email: "nazmul@caresync.com",
    password: "Patient@123",
    name: "Nazmul Huda",
    phone: "+880 1811 223 377",
    age: 52,
    gender: "male",
    address: "Choufaldandi, Cox's Bazar",
    bio: "",
  },
  {
    email: "priya@caresync.com",
    password: "Patient@123",
    name: "Priya Barua",
    phone: "+880 1811 223 388",
    age: 34,
    gender: "female",
    address: "Hotel Motel Zone, Cox's Bazar",
    bio: "",
  },
];

const REVIEW_COMMENTS = [
  "Listened carefully and explained every report in simple language. The follow-up plan was very clear.",
  "Booking through CareSync was smooth and the consultation started on time. Highly recommend.",
  "Very reassuring experience. I finally understood my medication schedule and the warning signs to watch for.",
  "Thorough assessment and honest advice — no unnecessary tests. The hospital team was courteous.",
  "The online consultation worked perfectly from Cox's Bazar. The prescription appeared in the app right away.",
  "Kind, patient and professional. My symptoms have improved a lot since following the plan.",
  "Clear clinical explanation and a well-organised OPD process. Waiting time was short.",
  "Appreciated that the doctor discussed lifestyle changes alongside medicine and answered all my questions.",
];

const DEPT_CLINICAL = {
  cardiology: {
    diagnoses: ["Stage 1 hypertension — lifestyle and medication review", "Stable angina — follow-up assessment", "Palpitations with normal ECG — anxiety-related", "Hyperlipidaemia — statin review"],
    meds: [
      { name: "Amlodipine", dosage: "5 mg", frequency: "Once daily at night", duration: "30 days", instructions: "Take after dinner and monitor home BP twice weekly." },
      { name: "Atorvastatin", dosage: "10 mg", frequency: "Once daily", duration: "30 days", instructions: "Take at bedtime." },
    ],
    advice: "Reduce added salt to under 5 g per day, walk 30 minutes five days a week, and keep a home blood pressure log.",
  },
  neurology: {
    diagnoses: ["Migraine without aura — trigger review and prophylaxis discussion", "Tension-type headache with poor sleep", "Distal symmetric polyneuropathy — glycaemic review", "Well-controlled focal epilepsy — medication review"],
    meds: [
      { name: "Paracetamol", dosage: "500 mg", frequency: "Up to three times daily as needed", duration: "5 days", instructions: "Take after food; do not exceed 3 g in 24 hours." },
      { name: "Amitriptyline", dosage: "10 mg", frequency: "Once daily at bedtime", duration: "21 days", instructions: "May cause drowsiness; avoid driving right after the dose." },
    ],
    advice: "Keep a headache diary with sleep hours, screen time and meals. Stay hydrated and limit painkillers to fewer than 10 days per month.",
  },
  pediatrics: {
    diagnoses: ["Acute viral upper respiratory tract infection", "Mild childhood asthma — inhaler technique reviewed", "Acute gastroenteritis with mild dehydration", "Routine growth and immunization review"],
    meds: [
      { name: "Paracetamol syrup", dosage: "10 mg/kg per dose", frequency: "Every 6 hours if fever", duration: "3 days", instructions: "Use the measuring cup provided; give after food." },
      { name: "Oral rehydration salts", dosage: "1 sachet in 1 L water", frequency: "Small sips after each loose stool", duration: "Until recovery", instructions: "Discard prepared solution after 24 hours." },
    ],
    advice: "Encourage fluids and rest. Return promptly if the child refuses feeds, becomes drowsy, breathes fast or has persistent fever beyond three days.",
  },
  dermatology: {
    diagnoses: ["Moderate acne vulgaris — topical combination therapy", "Subacute eczema with skin barrier impairment", "Chronic spontaneous urticaria — antihistamine optimisation", "Telogen effluvium — nutritional and stress-related review"],
    meds: [
      { name: "Adapalene 0.1% gel", dosage: "Thin layer", frequency: "Once daily at night", duration: "8 weeks", instructions: "Apply to dry skin and use sunscreen every morning." },
      { name: "Cetirizine", dosage: "10 mg", frequency: "Once daily", duration: "14 days", instructions: "Take at bedtime if drowsy." },
    ],
    advice: "Use a gentle fragrance-free cleanser and moisturiser daily. Avoid scrubbing and do not pick active lesions.",
  },
  orthopedics: {
    diagnoses: ["Early medial compartment knee osteoarthritis", "Mechanical lower back pain — core stability plan", "Lateral ankle sprain — grade I", "Cervical muscle spasm — posture-related"],
    meds: [
      { name: "Naproxen", dosage: "250 mg", frequency: "Twice daily after meals", duration: "7 days", instructions: "Take after food; stop if stomach pain occurs." },
      { name: "Calcium + Vitamin D3", dosage: "500 mg / 400 IU", frequency: "Once daily", duration: "30 days", instructions: "Take with a meal." },
    ],
    advice: "Continue gentle range-of-motion exercises and physiotherapy. Avoid heavy lifting and prolonged squatting; keep body weight within a healthy range.",
  },
  "general-medicine": {
    diagnoses: ["Acute viral upper respiratory tract infection", "Type 2 diabetes mellitus — medication and diet review", "Iron deficiency anaemia — dietary and laboratory follow-up", "Uncomplicated urinary tract infection"],
    meds: [
      { name: "Paracetamol", dosage: "500 mg", frequency: "Three times daily after meals", duration: "4 days", instructions: "Take after food; stop once fever settles for 24 hours." },
      { name: "Metformin SR", dosage: "500 mg", frequency: "Once daily with dinner", duration: "30 days", instructions: "Swallow whole with water; report persistent nausea." },
    ],
    advice: "Maintain good hydration and a balanced diet, complete the prescribed course, and book a follow-up with recent test reports.",
  },
};

function credentialDocForSeed(doc) {
  const names = {
    cardiology: "Cardiology",
    neurology: "Neurology",
    pediatrics: "Pediatrics",
    dermatology: "Dermatology",
    orthopedics: "Orthopedics",
    "general-medicine": "General Medicine",
  };
  return {
    ...doc,
    departmentName: names[doc.department],
    licenseIssuedBy: "Bangladesh Medical & Dental Council",
  };
}

async function seed() {
  console.log("🌱 Seeding CareSync — Fouad Al-Khateeb Hospital, Cox's Bazar…");
  await connectDB();

  await Promise.all([
    User.deleteMany({}),
    Doctor.deleteMany({}),
    Slot.deleteMany({}),
    Appointment.deleteMany({}),
    Payment.deleteMany({}),
    Review.deleteMany({}),
    ContactTicket.deleteMany({}),
  ]);

  const [adminHash, doctorHash, patientHash] = await Promise.all([
    bcrypt.hash("Admin@1234", 10),
    bcrypt.hash("Doctor@123", 10),
    bcrypt.hash("Patient@123", 10),
  ]);

  /* ── Admin ─────────────────────────────────────────────────────────────── */
  const admin = await User.create({
    name: "Nabila Karim",
    email: "admin@caresync.com",
    passwordHash: adminHash,
    role: "admin",
    phone: "+880 1710 445 500",
    city: "Cox's Bazar",
    address: "CareSync Operations, Fouad Al-Khateeb Hospital, Cox's Bazar",
    bio: "Platform administrator overseeing specialist verification, patient safety and financial audit at CareSync.",
  });

  /* ── Doctors & specialist profiles ─────────────────────────────────────── */
  const doctorUsers = {};
  const doctorProfiles = {};

  for (const doc of DOCTOR_SEED) {
    generateCredentialFile(credentialDocForSeed(doc));
    const user = await User.create({
      name: doc.name,
      email: doc.email,
      passwordHash: doctorHash,
      role: "operator",
      phone: doc.phone,
      city: "Cox's Bazar",
      address: HOSPITAL.address,
      avatar: doc.avatar,
      bio: doc.bio,
    });
    doctorUsers[doc.slug] = user;

    const profile = await Doctor.create({
      user: user._id,
      name: doc.name,
      department: doc.department,
      designation: doc.designation,
      qualifications: doc.qualifications,
      experienceYears: doc.experienceYears,
      consultationFee: doc.consultationFee,
      followUpFee: doc.followUpFee,
      bio: doc.bio,
      languages: ["Bangla", "English"],
      conditionsTreated: doc.conditionsTreated,
      registrationNumber: doc.registrationNumber,
      licenseDocument: `${env.apiUrl}/credentials/${doc.slug}.svg`,
      licenseIssuedBy: "Bangladesh Medical & Dental Council",
      clinicAffiliation: HOSPITAL.affiliation,
      location: HOSPITAL.city,
      address: HOSPITAL.address,
      room: doc.room,
      onlineAvailable: true,
      inPersonAvailable: true,
      verificationStatus: doc.pending ? "pending" : "approved",
      verified: !doc.pending,
      verificationBadge: !doc.pending && doc.badge !== false,
      rejectionReason: "",
      featured: Boolean(doc.featured),
      isActive: true,
      responseTime: "Within 2 hours",
      availabilityNote: `Consultations at ${HOSPITAL.name}, Cox's Bazar — in-person and secure video.`,
    });
    doctorProfiles[doc.slug] = profile;
  }

  const approvedSlugs = DOCTOR_SEED.filter((d) => !d.pending).map((d) => d.slug);

  /* ── Patients ──────────────────────────────────────────────────────────── */
  const patientUsers = {};
  for (const p of PATIENT_SEED) {
    const user = await User.create({
      name: p.name,
      email: p.email,
      passwordHash: patientHash,
      role: "patient",
      phone: p.phone,
      city: "Cox's Bazar",
      address: p.address,
      bio: p.bio,
      savedDoctors:
        p.email === "patient@caresync.com"
          ? [doctorProfiles["sadia-islam"]._id, doctorProfiles["maliha-rahman"]._id]
          : [],
    });
    patientUsers[p.email] = user;
  }

  const mainPatient = patientUsers["patient@caresync.com"];
  const extraPatients = Object.entries(patientUsers)
    .filter(([email]) => email !== "patient@caresync.com")
    .map(([, user]) => user);

  /* ── Helpers for appointments, slots, payments ─────────────────────────── */
  let refSeq = 1000;
  let txnSeq = 1000;
  const nextBookingRef = () => `CS-SEED-${++refSeq}`;
  const nextTxnId = (prefix = "HIST") => `CS-TXN-${prefix}-${++txnSeq}`;

  async function createSlot(doctorSlug, { date, startTime, endTime, mode, status = "available", appointment = null, fee }) {
    const doc = DOCTOR_SEED.find((d) => d.slug === doctorSlug);
    const profile = doctorProfiles[doctorSlug];
    return Slot.create({
      doctor: doctorUsers[doctorSlug]._id,
      doctorProfile: profile._id,
      doctorName: doc.name,
      department: doc.department,
      clinicAffiliation: HOSPITAL.affiliation,
      date,
      startTime,
      endTime,
      fee: fee ?? doc.consultationFee,
      mode,
      status,
      appointment,
    });
  }

  async function createPaymentFor(appointment, { status = "paid", createdAt = new Date(), gateway = "demo", prefix = "HIST" } = {}) {
    const transactionId = nextTxnId(prefix);
    const paidAt = status === "paid" ? new Date(createdAt.getTime() + 6 * 60 * 1000) : undefined;
    const payment = await Payment.create({
      appointment: appointment._id,
      bookingRef: appointment.bookingRef,
      patient: appointment.patient,
      patientName: appointment.patientName,
      doctor: appointment.doctor,
      doctorName: appointment.doctorName,
      department: appointment.department,
      amount: appointment.fee,
      currency: "BDT",
      gateway,
      transactionId,
      status,
      valId: status === "paid" ? `SEED-VAL-${txnSeq}` : "",
      bankTransactionId: status === "paid" ? `SEED-BANK-${txnSeq}` : "",
      cardType: status === "paid" ? "VISA" : "",
      paidAt,
      rawResponse: { seeded: true, gateway: "demo", outcome: status },
    });
    await Payment.collection.updateOne(
      { _id: payment._id },
      { $set: { createdAt, updatedAt: createdAt, ...(paidAt ? { paidAt } : {}) } }
    );
    return payment;
  }

  async function createCompletedAppointment({
    doctorSlug,
    patientUser,
    date,
    startTime,
    mode,
    fee,
    createdAt,
    reason,
    diagnosis,
    medications,
    advice,
    notes,
    rating,
    comment,
    bookingRef,
    attachmentName = "",
    attachmentUrl = "",
  }) {
    const docItem = DOCTOR_SEED.find((d) => d.slug === doctorSlug);
    const docProfile = doctorProfiles[doctorSlug];
    const slot = await createSlot(doctorSlug, {
      date,
      startTime,
      endTime: addMinutes(startTime, 30),
      mode,
      status: "booked",
      fee,
    });
    const appointment = await Appointment.create({
      bookingRef: bookingRef || nextBookingRef(),
      patient: patientUser._id,
      patientName: patientUser.name,
      patientEmail: patientUser.email,
      patientPhone: patientUser.phone || "+880 1700 000000",
      patientAge: PATIENT_SEED.find((p) => p.email === patientUser.email)?.age,
      patientGender: PATIENT_SEED.find((p) => p.email === patientUser.email)?.gender || "",
      reason,
      doctor: doctorUsers[doctorSlug]._id,
      doctorName: docItem.name,
      doctorProfile: docProfile._id,
      department: docItem.department,
      clinicAffiliation: HOSPITAL.affiliation,
      slot: slot._id,
      date,
      startTime,
      endTime: addMinutes(startTime, 30),
      mode,
      fee,
      status: "completed",
      paymentStatus: "paid",
      checkedIn: true,
      checkedInAt: createdAt,
      prescription: {
        diagnosis,
        medications,
        advice,
        followUpDate: dateOffset(-Math.max(0, 0) + 14), // overwritten below if needed
        issuedAt: createdAt,
      },
      consultationNotes: notes,
      notesAttachment: attachmentUrl ? { name: attachmentName, url: attachmentUrl } : { name: "", url: "" },
      completedAt: createdAt,
      holdExpiresAt: undefined,
    });

    // Keep follow-up dates in the past for completed historical visits.
    const followUp = new Date(createdAt);
    followUp.setDate(followUp.getDate() + 14);
    const followUpISO = `${followUp.getFullYear()}-${pad(followUp.getMonth() + 1)}-${pad(followUp.getDate())}`;
    await Appointment.updateOne({ _id: appointment._id }, { $set: { "prescription.followUpDate": followUpISO } });

    slot.appointment = appointment._id;
    await slot.save();

    await Appointment.collection.updateOne(
      { _id: appointment._id },
      { $set: { createdAt, updatedAt: createdAt, completedAt: createdAt, checkedInAt: createdAt } }
    );
    appointment.createdAt = createdAt;

    await createPaymentFor(appointment, { status: "paid", createdAt, prefix: "HIST" });

    if (rating) {
      const review = await Review.create({
        appointment: appointment._id,
        patient: patientUser._id,
        patientName: patientUser.name,
        doctor: doctorUsers[doctorSlug]._id,
        doctorProfile: docProfile._id,
        rating,
        comment,
      });
      await Review.collection.updateOne(
        { _id: review._id },
        { $set: { createdAt: new Date(createdAt.getTime() + 60 * 60 * 1000), updatedAt: createdAt } }
      );
    }
    return appointment;
  }

  async function createUpcomingAppointment({
    doctorSlug,
    patientUser,
    date,
    startTime,
    mode,
    fee,
    reason,
    paid = true,
    age,
    gender,
    minutesAgo = 40,
  }) {
    const docItem = DOCTOR_SEED.find((d) => d.slug === doctorSlug);
    const docProfile = doctorProfiles[doctorSlug];
    const slot = await createSlot(doctorSlug, {
      date,
      startTime,
      endTime: addMinutes(startTime, 30),
      mode,
      fee,
      status: paid ? "booked" : "reserved",
    });
    const createdAt = new Date(Date.now() - minutesAgo * 60 * 1000);
    const appointment = await Appointment.create({
      bookingRef: nextBookingRef(),
      patient: patientUser._id,
      patientName: patientUser.name,
      patientEmail: patientUser.email,
      patientPhone: patientUser.phone,
      patientAge: age,
      patientGender: gender,
      reason,
      doctor: doctorUsers[doctorSlug]._id,
      doctorName: docItem.name,
      doctorProfile: docProfile._id,
      department: docItem.department,
      clinicAffiliation: HOSPITAL.affiliation,
      slot: slot._id,
      date,
      startTime,
      endTime: addMinutes(startTime, 30),
      mode,
      fee,
      status: paid ? "confirmed" : "pending",
      paymentStatus: paid ? "paid" : "unpaid",
      holdExpiresAt: paid ? undefined : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    slot.appointment = appointment._id;
    await slot.save();

    if (paid) {
      await createPaymentFor(appointment, { status: "paid", createdAt, prefix: "UPCOMING" });
    }
    return appointment;
  }

  /* ── Historical completed visits + reviews (last ~5 months) ────────────── */
  console.log("  · creating historical consultations and reviews…");
  const timeSlots = [
    ["09:00", "09:30"],
    ["09:30", "10:00"],
    ["10:00", "10:30"],
    ["10:30", "11:00"],
    ["15:00", "15:30"],
    ["15:30", "16:00"],
    ["16:00", "16:30"],
    ["16:30", "17:00"],
  ];

  for (let j = 0; j < approvedSlugs.length; j += 1) {
    const slug = approvedSlugs[j];
    const docItem = DOCTOR_SEED.find((d) => d.slug === slug);
    const clinical = DEPT_CLINICAL[docItem.department];
    for (let k = 0; k < 8; k += 1) {
      const daysAgo = 8 + k * 16 + (j % 3) * 2;
      const date = dateOffset(-daysAgo);
      const [startTime] = timeSlots[k];
      const patientUser = extraPatients[(j * 3 + k) % extraPatients.length];
      const createdAt = pastMoment(daysAgo, 9 + (k % 5));
      const meds = clinical.meds.map((m) => ({ ...m }));
      const notes = `Reviewed history and examination findings. Vitals stable. Advised adherence to the medication plan, hydration and warning-sign education. Follow-up arranged in two weeks with relevant reports.`;
      await createCompletedAppointment({
        doctorSlug: slug,
        patientUser,
        date,
        startTime,
        mode: k % 2 === 0 ? "In-Person" : "Online",
        fee: docItem.consultationFee,
        createdAt,
        reason: docItem.conditionsTreated[k % docItem.conditionsTreated.length] + " — review consultation",
        diagnosis: clinical.diagnoses[(j + k) % clinical.diagnoses.length],
        medications: meds,
        advice: clinical.advice,
        notes,
        rating: docItem.ratingPattern[k % docItem.ratingPattern.length],
        comment: REVIEW_COMMENTS[(j * 2 + k) % REVIEW_COMMENTS.length],
        attachmentName: k % 3 === 0 ? "Visit summary (demo link)" : "",
        attachmentUrl: k % 3 === 0 ? "https://caresync-health.vercel.app/how-it-works" : "",
      });
    }
  }

  /* ── Main patient Farhan's completed visits ────────────────────────────── */
  const now = new Date();

  const farhanArifCompletedAt = pastMoment(24, 10, 15);
  await createCompletedAppointment({
    doctorSlug: "arif-rahman",
    patientUser: mainPatient,
    date: dateOffset(-24),
    startTime: "10:00",
    mode: "In-Person",
    fee: 1500,
    createdAt: farhanArifCompletedAt,
    reason: "Follow-up for elevated blood pressure and occasional palpitations after starting medication.",
    diagnosis: "Stage 1 hypertension with benign palpitations — improving on therapy",
    medications: [
      { name: "Amlodipine", dosage: "5 mg", frequency: "Once daily at night", duration: "30 days", instructions: "Take after dinner; record home BP twice weekly." },
      { name: "Rosuvastatin", dosage: "10 mg", frequency: "Once daily", duration: "30 days", instructions: "Take at bedtime." },
    ],
    advice: "Keep added salt under 5 g/day, continue brisk walks 5 days a week, and bring your home BP diary to the next visit.",
    notes: "BP 128/82 mmHg today, pulse 76/min regular. No chest pain or breathlessness. ECG unchanged. Continue current doses and review in 3 weeks with lipid profile.",
    rating: 5,
    comment: "Dr. Arifur Rahman explained my BP readings and reports patiently. The clinic was punctual and the e-prescription reached my phone immediately.",
    bookingRef: "CS-MAIN-2001",
    attachmentName: "ECG summary — 24 days ago",
    attachmentUrl: "https://caresync-health.vercel.app/how-it-works",
  });

  const farhanRakibCompletedAt = pastMoment(52, 17, 20);
  await createCompletedAppointment({
    doctorSlug: "rakibul-islam",
    patientUser: mainPatient,
    date: dateOffset(-52),
    startTime: "17:00",
    mode: "Online",
    fee: 800,
    createdAt: farhanRakibCompletedAt,
    reason: "Fever, sore throat and dry cough for three days.",
    diagnosis: "Acute viral upper respiratory tract infection",
    medications: [
      { name: "Paracetamol", dosage: "500 mg", frequency: "Three times daily after meals", duration: "4 days", instructions: "Take after food; stop once fever-free for 24 hours." },
      { name: "Warm saline gargle", dosage: "—", frequency: "Three times daily", duration: "4 days", instructions: "Gargle for 30 seconds and spit out." },
    ],
    advice: "Rest, drink plenty of fluids, and monitor temperature twice daily. Seek review if fever persists beyond 3 days or breathing becomes difficult.",
    notes: "Video consultation. Alert and well hydrated. Throat mildly erythematous, chest clear. No red flags for lower respiratory infection. Symptomatic management advised.",
    rating: 5,
    comment: "The online consultation was quick and reassuring. Dr. Rakibul clearly explained which symptoms would need an in-person review.",
    bookingRef: "CS-MAIN-2002",
  });

  /* ── Main patient's cancelled visit + cancelled payment (audit demo) ───── */
  await createSlot("maliha-rahman", {
    date: dateOffset(-18),
    startTime: "12:00",
    endTime: "12:30",
    mode: "Online",
    status: "available",
  });
  const cancelledAppt = await Appointment.create({
    bookingRef: "CS-MAIN-2003",
    patient: mainPatient._id,
    patientName: mainPatient.name,
    patientEmail: mainPatient.email,
    patientPhone: mainPatient.phone,
    patientAge: 38,
    patientGender: "male",
    reason: "Recurring skin rash on forearms after outdoor work.",
    doctor: doctorUsers["maliha-rahman"]._id,
    doctorName: "Maliha Rahman",
    doctorProfile: doctorProfiles["maliha-rahman"]._id,
    department: "dermatology",
    clinicAffiliation: HOSPITAL.affiliation,
    slot: new mongoose.Types.ObjectId(),
    date: dateOffset(-18),
    startTime: "12:00",
    endTime: "12:30",
    mode: "Online",
    fee: 1000,
    status: "cancelled",
    paymentStatus: "unpaid",
    cancelledBy: "patient",
    cancellationReason: "Schedule changed — had to travel out of Cox's Bazar.",
    cancelledAt: pastMoment(19, 18, 30),
  });
  const cancelMoment = pastMoment(19, 18, 25);
  await Appointment.collection.updateOne(
    { _id: cancelledAppt._id },
    { $set: { createdAt: cancelMoment, updatedAt: cancelMoment } }
  );
  await createPaymentFor(cancelledAppt, { status: "cancelled", createdAt: cancelMoment, prefix: "CANCEL" });

  /* ── Additional failed payment record for transaction audit ────────────── */
  await createSlot("imran-hossain", {
    date: dateOffset(-6),
    startTime: "11:00",
    endTime: "11:30",
    mode: "Online",
    status: "available",
  });
  const failedAppt = await Appointment.create({
    bookingRef: "CS-SEED-FAIL-01",
    patient: patientUsers["sabbir@caresync.com"]._id,
    patientName: "Sabbir Ahmed",
    patientEmail: "sabbir@caresync.com",
    patientPhone: "+880 1811 223 355",
    patientAge: 46,
    patientGender: "male",
    reason: "Itchy skin rash on both arms for five days.",
    doctor: doctorUsers["imran-hossain"]._id,
    doctorName: "Imran Hossain",
    doctorProfile: doctorProfiles["imran-hossain"]._id,
    department: "dermatology",
    clinicAffiliation: HOSPITAL.affiliation,
    slot: new mongoose.Types.ObjectId(),
    date: dateOffset(-6),
    startTime: "11:00",
    endTime: "11:30",
    mode: "Online",
    fee: 900,
    status: "cancelled",
    paymentStatus: "unpaid",
    cancelledBy: "patient",
    cancellationReason: "Payment could not be completed at checkout.",
    cancelledAt: pastMoment(7, 15, 10),
  });
  const failedMoment = pastMoment(7, 15, 5);
  await Appointment.collection.updateOne(
    { _id: failedAppt._id },
    { $set: { createdAt: failedMoment, updatedAt: failedMoment } }
  );
  await createPaymentFor(failedAppt, { status: "failed", createdAt: failedMoment, prefix: "FAILED" });

  /* ── Upcoming / pending bookings for dashboards ────────────────────────── */
  console.log("  · creating upcoming schedules, queue and pending payments…");

  // Dr. Arif's OPD queue — main patient + 3 other confirmed patients
  await createUpcomingAppointment({
    doctorSlug: "arif-rahman",
    patientUser: mainPatient,
    date: dateOffset(1),
    startTime: "17:00",
    mode: "In-Person",
    fee: 1500,
    reason: "Follow-up for elevated blood pressure and occasional palpitations. Home BP log attached.",
    age: 38,
    gender: "male",
    minutesAgo: 95,
  });
  await createUpcomingAppointment({
    doctorSlug: "arif-rahman",
    patientUser: patientUsers["sabbir@caresync.com"],
    date: dateOffset(1),
    startTime: "17:30",
    mode: "Online",
    fee: 1500,
    reason: "Chest tightness while climbing stairs for two weeks; family history of heart disease.",
    age: 46,
    gender: "male",
    minutesAgo: 70,
  });
  await createUpcomingAppointment({
    doctorSlug: "arif-rahman",
    patientUser: patientUsers["jannatul@caresync.com"],
    date: dateOffset(1),
    startTime: "18:00",
    mode: "In-Person",
    fee: 1500,
    reason: "Palpitations at night and borderline high blood pressure readings at home.",
    age: 31,
    gender: "female",
    minutesAgo: 55,
  });
  await createUpcomingAppointment({
    doctorSlug: "arif-rahman",
    patientUser: patientUsers["rokeya@caresync.com"],
    date: dateOffset(2),
    startTime: "17:00",
    mode: "Online",
    fee: 1500,
    reason: "Post-angioplasty medication review and mild ankle swelling in the evenings.",
    age: 59,
    gender: "female",
    minutesAgo: 140,
  });

  // Dr. Tanvir (Neurology): Farhan's pending unpaid booking + one confirmed patient
  await createUpcomingAppointment({
    doctorSlug: "tanvir-ahmed",
    patientUser: mainPatient,
    date: dateOffset(2),
    startTime: "18:00",
    mode: "Online",
    fee: 1400,
    reason: "Recurring migraine with visual aura for the past three weeks.",
    age: 38,
    gender: "male",
    paid: false,
    minutesAgo: 12,
  });
  await createUpcomingAppointment({
    doctorSlug: "tanvir-ahmed",
    patientUser: patientUsers["nazmul@caresync.com"],
    date: dateOffset(1),
    startTime: "16:00",
    mode: "In-Person",
    fee: 1400,
    reason: "Tingling and numbness in both feet for two months; known type 2 diabetes.",
    age: 52,
    gender: "male",
    minutesAgo: 160,
  });

  // Dr. Sadia (Pediatrics)
  await createUpcomingAppointment({
    doctorSlug: "sadia-islam",
    patientUser: patientUsers["priya@caresync.com"],
    date: dateOffset(2),
    startTime: "10:00",
    mode: "Online",
    fee: 1000,
    reason: "My 4-year-old son has had a dry cough and runny nose for four days, worse at night.",
    age: 34,
    gender: "female",
    minutesAgo: 80,
  });

  // Additional confirmed bookings for a few other specialists
  await createUpcomingAppointment({
    doctorSlug: "kamrul-hasan",
    patientUser: patientUsers["nazmul@caresync.com"],
    date: dateOffset(3),
    startTime: "11:30",
    mode: "In-Person",
    fee: 1300,
    reason: "Right knee pain when using stairs for three months; previous X-ray available.",
    age: 52,
    gender: "male",
    minutesAgo: 200,
  });
  await createUpcomingAppointment({
    doctorSlug: "maliha-rahman",
    patientUser: patientUsers["jannatul@caresync.com"],
    date: dateOffset(2),
    startTime: "12:00",
    mode: "In-Person",
    fee: 1000,
    reason: "Recurring facial acne with dark spots for six months; tried over-the-counter creams.",
    age: 31,
    gender: "female",
    minutesAgo: 190,
  });

  /* ── Published slot inventory ──────────────────────────────────────────── */
  // Dr. Arif — remaining slots around the existing queue
  const arifSlots = [
    { day: 1, start: "18:30", mode: "In-Person" },
    { day: 2, start: "17:30", mode: "Online" },
    { day: 2, start: "18:00", mode: "In-Person" },
    { day: 3, start: "17:00", mode: "In-Person" },
    { day: 3, start: "17:30", mode: "Online" },
    { day: 4, start: "17:00", mode: "In-Person" },
    { day: 5, start: "17:00", mode: "Online" },
  ];
  for (const s of arifSlots) {
    await createSlot("arif-rahman", {
      date: dateOffset(s.day),
      startTime: s.start,
      endTime: addMinutes(s.start, 30),
      mode: s.mode,
    });
  }

  // Dr. Tanvir — extra slots around existing bookings
  const tanvirSlots = [
    { day: 1, start: "16:30", mode: "Online" },
    { day: 1, start: "17:00", mode: "In-Person" },
    { day: 2, start: "16:00", mode: "In-Person" },
    { day: 2, start: "18:30", mode: "Online" },
    { day: 3, start: "16:00", mode: "In-Person" },
    { day: 3, start: "16:30", mode: "Online" },
    { day: 4, start: "16:00", mode: "Online" },
  ];
  for (const s of tanvirSlots) {
    await createSlot("tanvir-ahmed", {
      date: dateOffset(s.day),
      startTime: s.start,
      endTime: addMinutes(s.start, 30),
      mode: s.mode,
    });
  }

  // Dr. Sadia — extra slots
  const sadiaSlots = [
    { day: 1, start: "10:00", mode: "In-Person" },
    { day: 1, start: "10:30", mode: "Online" },
    { day: 2, start: "10:30", mode: "In-Person" },
    { day: 3, start: "10:00", mode: "In-Person" },
    { day: 3, start: "10:30", mode: "Online" },
    { day: 4, start: "10:00", mode: "In-Person" },
  ];
  for (const s of sadiaSlots) {
    await createSlot("sadia-islam", {
      date: dateOffset(s.day),
      startTime: s.start,
      endTime: addMinutes(s.start, 30),
      mode: s.mode,
    });
  }

  // Dr. Nusrat — full availability
  const nusratSlots = [
    { day: 1, start: "11:00", mode: "In-Person" },
    { day: 1, start: "11:30", mode: "Online" },
    { day: 2, start: "11:00", mode: "In-Person" },
    { day: 2, start: "11:30", mode: "Online" },
    { day: 3, start: "11:00", mode: "In-Person" },
    { day: 4, start: "11:00", mode: "Online" },
  ];
  for (const s of nusratSlots) {
    await createSlot("nusrat-jahan", {
      date: dateOffset(s.day),
      startTime: s.start,
      endTime: addMinutes(s.start, 30),
      mode: s.mode,
    });
  }

  // Remaining specialists — morning/evening clinics over the next four days
  const remainingSlugs = approvedSlugs.filter(
    (slug) => !["arif-rahman", "tanvir-ahmed", "sadia-islam", "nusrat-jahan"].includes(slug)
  );
  const morningTimes = [
    ["09:30", "10:00", "In-Person"],
    ["10:30", "11:00", "Online"],
    ["12:00", "12:30", "In-Person"],
  ];
  const eveningTimes = [
    ["18:00", "18:30", "In-Person"],
    ["19:00", "19:30", "Online"],
    ["17:00", "17:30", "In-Person"],
  ];
  for (let i = 0; i < remainingSlugs.length; i += 1) {
    const slug = remainingSlugs[i];
    const pattern = i % 2 === 0 ? morningTimes : eveningTimes;
    for (let day = 1; day <= 4; day += 1) {
      for (let t = 0; t < pattern.length; t += 1) {
        const [startTime, endTime, mode] = pattern[t];
        // Publish two of the three slots per day to keep schedules realistic.
        if ((day + t) % 3 === 0) continue;
        const date = dateOffset(day);
        const exists = await Slot.exists({
          doctor: doctorUsers[slug]._id,
          date,
          startTime,
        });
        if (exists) continue;
        await createSlot(slug, { date, startTime, endTime, mode });
      }
    }
  }

  /* ── Recompute specialist rating aggregates from real reviews ──────────── */
  const ratingAgg = await Review.aggregate([
    {
      $group: {
        _id: "$doctorProfile",
        ratingAvg: { $avg: "$rating" },
        ratingCount: { $sum: 1 },
      },
    },
  ]);
  for (const row of ratingAgg) {
    await Doctor.updateOne(
      { _id: row._id },
      {
        $set: {
          ratingAvg: Math.round(row.ratingAvg * 10) / 10,
          ratingCount: row.ratingCount,
        },
      }
    );
  }

  /* ── Support tickets ───────────────────────────────────────────────────── */
  await ContactTicket.insertMany([
    {
      ticketRef: "TKT-8F3K2A",
      name: "Sabbir Ahmed",
      email: "sabbir@caresync.com",
      phone: "+880 1811 223 355",
      subject: "Unable to download payment receipt after booking",
      category: "payment",
      message:
        "I confirmed an online cardiology consultation yesterday and paid through the sandbox gateway. The booking shows Paid, but I could not find the receipt download button on my phone. Could you guide me?",
      status: "open",
      createdAt: new Date(now.getTime() - 5 * 60 * 60 * 1000),
      updatedAt: new Date(now.getTime() - 5 * 60 * 60 * 1000),
    },
    {
      ticketRef: "TKT-4M7Q9C",
      name: "Priya Barua",
      email: "priya@caresync.com",
      phone: "+880 1811 223 388",
      subject: "Reschedule request for pediatric video consultation",
      category: "appointment",
      message:
        "My son's online appointment with Dr. Sadia Islam is booked for the day after tomorrow at 10:00 AM. Is it possible to move it to the following morning because of a school event?",
      status: "in-progress",
      adminReply: "We have shared the request with Dr. Sadia's desk and will confirm the new slot within two hours.",
      createdAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(now.getTime() - 20 * 60 * 60 * 1000),
    },
    {
      ticketRef: "TKT-9R2L6D",
      name: "Rokeya Begum",
      email: "rokeya@caresync.com",
      phone: "+880 1811 223 344",
      subject: "Thank you for the home delivery of medicines",
      category: "feedback",
      message:
        "The prescription from Dr. Arifur Rahman was sent to Kolatoli Care Pharmacy and my medicines arrived the same evening. The process was much easier than travelling to the hospital twice.",
      status: "resolved",
      adminReply: "Thank you for the kind feedback — we have shared it with the pharmacy partner and Dr. Arif's team.",
      createdAt: new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
    },
    {
      ticketRef: "TKT-6T1P8E",
      name: "Jannatul Ferdous",
      email: "jannatul@caresync.com",
      phone: "+880 1811 223 366",
      subject: "Profile photo upload stuck on loading",
      category: "technical",
      message:
        "When I try to update my profile photo from Chrome on Android, the upload spinner keeps running and then shows a timeout message. My internet connection is stable. Please advise.",
      status: "open",
      createdAt: new Date(now.getTime() - 9 * 60 * 60 * 1000),
      updatedAt: new Date(now.getTime() - 9 * 60 * 60 * 1000),
    },
  ]);

  /* ── Summary ───────────────────────────────────────────────────────────── */
  const [userCount, doctorCount, slotCount, apptCount, paymentCount, reviewCount] = await Promise.all([
    User.countDocuments(),
    Doctor.countDocuments(),
    Slot.countDocuments(),
    Appointment.countDocuments(),
    Payment.countDocuments(),
    Review.countDocuments(),
  ]);

  console.log("\n✅ Seed complete");
  console.log(`   Users: ${userCount} · Specialists: ${doctorCount} · Slots: ${slotCount}`);
  console.log(`   Appointments: ${apptCount} · Payments: ${paymentCount} · Reviews: ${reviewCount}`);
  console.log("\n🔑 Demo accounts");
  console.log("   Admin     : admin@caresync.com / Admin@1234");
  console.log("   Operator  : dr.arif@caresync.com / Doctor@123   (Dr. Arifur Rahman, Cardiology)");
  console.log("   Operator  : dr.sadia@caresync.com / Doctor@123  (Dr. Sadia Islam, Pediatrics)");
  console.log("   Patient   : patient@caresync.com / Patient@123  (Farhan Chowdhury)");
  console.log("   Pending   : dr.nafisa@caresync.com / Doctor@123 (awaiting verification)");
  console.log(`   Admin id  : ${admin._id}`);

  await disconnectDB();
  await mongoose.disconnect().catch(() => {});
}

seed().catch(async (error) => {
  console.error("❌ Seed failed:", error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
