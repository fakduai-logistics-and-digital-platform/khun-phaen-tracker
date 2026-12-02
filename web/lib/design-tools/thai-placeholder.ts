// Thai filler text for layout tests. Thai writes words without spaces and separates sentences with a space,
// so generated text follows that rule instead of joining every word with a space as Latin lorem ipsum does.

const COMMON = (
  "ระบบ งาน ข้อมูล ผู้ใช้ การออกแบบ หน้าจอ เนื้อหา ตัวอย่าง ทดสอบ โครงการ ทีมงาน การประชุม รายงาน สรุปผล " +
  "เป้าหมาย แผนงาน กิจกรรม บริการ ลูกค้า สินค้า ราคา คุณภาพ ความสะดวก ประสบการณ์ การใช้งาน รูปแบบ ขั้นตอน " +
  "รายละเอียด หัวข้อ เอกสาร รูปภาพ สีสัน ตัวอักษร พื้นที่ ด้านบน ด้านล่าง วันนี้ พรุ่งนี้ ช่วงเช้า ช่วงบ่าย เวลา " +
  "กำหนดการ ติดต่อ สอบถาม เพิ่มเติม จัดการ บันทึก แก้ไข ตรวจสอบ อนุมัติ ส่งต่อ ร่วมกัน พัฒนา ปรับปรุง " +
  "เรียบร้อย สำเร็จ ชัดเจน ง่ายดาย รวดเร็ว ปลอดภัย เหมาะสม สำคัญ ทั่วไป ใหม่ล่าสุด หลัก ทางเลือก ความต้องการ " +
  "ผลลัพธ์ การเปลี่ยนแปลง ความคืบหน้า ปัญหา แนวทาง คำแนะนำ ประกาศ ข่าวสาร ชุมชน พนักงาน องค์กร ตลาด " +
  "ช่องทาง ออนไลน์ เครือข่าย ร้านค้า เมนู อาหาร เดินทาง ท่องเที่ยว สุขภาพ การศึกษา ครอบครัว"
).split(" ");

const CONNECTORS = "และ หรือ แต่ เพื่อ โดย ใน ของ กับ จาก ให้ ได้ จะ ที่ ซึ่ง ไม่ ทุก หลาย บาง อย่าง ตาม ระหว่าง".split(
  " ",
);

/** Words with stacked vowels and tone marks, and consonants that reach above or below the line. */
const TRICKY = (
  "น้ำ ที่นี่ ปู่ย่า ญี่ปุ่น กุ้ง ปั้นแต่ง เปลี่ยนแปลง ผู้ใหญ่ ฤดูกาล ฎีกา ปฏิบัติ ฐานข้อมูล ศักดิ์สิทธิ์ ตุ๊กตา " +
  "ก๋วยเตี๋ยว ปิ่นโต จั๊กจั่น อึ้ง คลื่น ญาติ บุญคุณ ฟุ้งซ่าน ฝึกฝน ป้ายประกาศ พฤกษชาติ กฎหมาย ปฏิทิน " +
  "ไอศกรีม เอื้อเฟื้อ ทั่วถึง ฉุกเฉิน ปั๊มน้ำ ปุ๋ย กระเป๋า เจ๋ง ซื่อสัตย์ ผู้เชี่ยวชาญ"
).split(" ");

const MIXED = [
  "API",
  "Dashboard",
  "Login",
  "2026",
  "OK",
  "Email",
  "Wi-Fi",
  "1,250 บาท",
  "15 นาที",
  "08:30 น.",
  "3 ชั่วโมง",
  "v2.1",
  "Q4",
  "100%",
];

export type PlaceholderUnit = "paragraphs" | "sentences" | "words";
export type PlaceholderOptions = { unit: PlaceholderUnit; count: number; tricky: boolean; mixed: boolean; seed: number };

/** mulberry32: small, seeded, so "generate again" gives a new text and the same seed gives the same text. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generatePlaceholder({ unit, count, tricky, mixed, seed }: PlaceholderOptions) {
  const next = random(seed);
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
  const between = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));

  const word = () => {
    const roll = next();
    if (tricky && roll < 0.3) return pick(TRICKY);
    if (mixed && roll > 0.9) return ` ${pick(MIXED)} `;
    return roll < 0.75 ? pick(COMMON) : pick(CONNECTORS);
  };
  const sentence = () =>
    Array.from({ length: between(4, 9) }, word)
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  const paragraph = () => Array.from({ length: between(3, 6) }, sentence).join(" ");

  const n = Math.min(Math.max(1, Math.round(count)), unit === "words" ? 500 : 50);
  if (unit === "words") return Array.from({ length: n }, word).join("").replace(/\s+/g, " ").trim();
  if (unit === "sentences") return Array.from({ length: n }, sentence).join(" ");
  return Array.from({ length: n }, paragraph).join("\n\n");
}
