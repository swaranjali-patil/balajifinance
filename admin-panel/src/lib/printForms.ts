import { escapeHtml, formatInr } from "./formatters";
import type { CompanySettings, Customer, Loan } from "../types/domain";

function buildPrintHeader(company: CompanySettings): string {
  return `<div class="head">
    <img src="${window.location.origin}/profile-logo.png" alt="Logo"/>
    <div>
      <h1>${escapeHtml(company.name)}</h1>
      <div>${escapeHtml(company.address || "Sangli, Maharashtra")} · License: ${escapeHtml(company.licenseNumber || "—")} · Ph: ${escapeHtml(company.phone || "—")}</div>
    </div>
  </div>`;
}

const BASE_PRINT_STYLE = `
  body { font-family: "Noto Sans Devanagari", "Segoe UI", sans-serif; padding: 28px; color: #132943; line-height: 1.5; }
  .head { display:flex; align-items:center; gap:14px; border-bottom:2px solid #007967; padding-bottom:12px; margin-bottom:14px; }
  img { width:54px; height:54px; border-radius:999px; }
  h1 { margin:0; font-size:20px; }
  h2 { margin:14px 0 8px; font-size:16px; color:#007967; }
  .meta { display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px; margin:12px 0; }
  .box { border:1px solid #cbd5e1; border-radius:8px; padding:12px; margin:12px 0; font-size:13px; }
  table { width:100%; border-collapse:collapse; margin-top:12px; font-size:12px; }
  th,td { border:1px solid #cbd5e1; padding:7px 8px; text-align:left; }
  th { background:#f1f5f9; }
  .sign { margin-top:44px; display:flex; justify-content:space-between; gap:20px; font-size:13px; }
`;

export function printMarathiApplicationForm(params: {
  company: CompanySettings;
  customer: Customer;
  loan?: Loan;
}): void {
  const popup = window.open("", "_blank", "width=800,height=920");
  if (!popup) return;
  const { company, customer, loan } = params;

  const refsRows = (customer.references ?? [])
    .map(
      (r, i) =>
        `<tr><td>${i + 1}</td><td>${escapeHtml(r.name)}</td><td>${escapeHtml(r.relation)}</td><td>${escapeHtml(r.phone)}</td></tr>`,
    )
    .join("");

  const scheduleRows = (loan?.rows ?? [])
    .map(
      (r, i) =>
        `<tr><td>हप्ता #${i + 1}</td><td>${r.date}</td><td>${formatInr(r.amount)}</td><td>${r.paid ? "जमा" : "बाकी"}</td></tr>`,
    )
    .join("");

  const penaltyText = loan
    ? formatInr(loan.dailyPenaltyPaise ?? 25000)
    : "₹250 / ₹50";

  popup.document.write(`<!doctype html>
<html lang="mr"><head><meta charset="utf-8"><title>कर्ज मागणी अर्ज व हमीपत्र - ${escapeHtml(customer.name)}</title>
<style>${BASE_PRINT_STYLE}</style></head><body>
${buildPrintHeader(company)}
<h2>सदर कर्ज मागणी अर्ज व स्व-इच्छेचे हमीपत्र (Loan Application &amp; Consent)</h2>
<div class="meta">
  <div><b>नोंदणी क्रमांक (Reg ID):</b> ${escapeHtml(customer.registrationId ?? customer.id)}</div>
  <div><b>मोबाईल क्रमांक:</b> ${escapeHtml(customer.phone)}</div>
  <div><b>अर्जदाराचे नाव:</b> ${escapeHtml(customer.name)}</div>
  <div><b>आधार (Masked):</b> ${escapeHtml(customer.aadhaarMasked || "—")} · <b>PAN:</b> ${escapeHtml(customer.pan || "—")}</div>
  <div><b>लिंग (Gender):</b> ${escapeHtml(customer.gender || "—")} · <b>जात/प्रवर्ग (Caste):</b> ${escapeHtml(customer.caste || "—")}</div>
  <div><b>कर्जाचा हेतू (Purpose):</b> ${escapeHtml(loan?.loanPurpose ?? customer.loanPurpose ?? "—")}</div>
  <div style="grid-column:span 2"><b>पत्ता (Address):</b> ${escapeHtml(customer.address || "—")} ${customer.village ? `(${escapeHtml(customer.village)})` : ""}</div>
  ${loan ? `<div><b>मंजूर रक्कम:</b> ${formatInr(loan.principal)} · <b>वितरण रक्कम:</b> ${formatInr(loan.disbursedPaise ?? loan.principal)}</div><div><b>हप्ता कालावधी:</b> दर ८ दिवसांनी (${loan.rows.length} हप्ते) · <b>वितरण वेळ:</b> ${escapeHtml(loan.disbursedAtIso ?? "—")}</div>` : ""}
</div>

<div class="box">
  <b>हमीपत्र व अटी (Marathi Undertaking):</b><br/>
  मी <b>${escapeHtml(customer.name)}</b> स्वखुशीने व कोणत्याही दबावाशिवाय <b>${escapeHtml(company.name)}</b> कडून वरीलप्रमाणे कर्जाची मागणी करत आहे.
  कर्जाचे सर्व हप्ते दर ८ दिवसांनी वेळेवर व AutoPay / UPI / रोख स्वरूपात परतफेड करण्याची मी पूर्ण जबाबदारी घेतो/घेते.
  हप्ता चुकल्यास प्रतिदिन <b>${penaltyText}</b> दंड आकारला जाईल व AutoPay बंद केल्यास किंवा परतफेड न झाल्यास कंपनी नियमांनुसार मोबाईल अ‍ॅप सेवा बंद (Freeze) करण्यास व माझ्या दिलेल्या संपर्क संदर्भ व्यक्तींशी संपर्क साधण्यास माझी पूर्ण सहमती आहे.
  सदर कर्जाबाबत व अर्जात दिलेली सर्व माहिती खरी व अचूक आहे.
</div>

${
  refsRows
    ? `<h2>साक्षीदार / संदर्भ संपर्क (Family &amp; Friend References)</h2>
<table><thead><tr><th>क्र.</th><th>नाव</th><th>नाते</th><th>मोबाईल क्रमांक</th></tr></thead><tbody>${refsRows}</tbody></table>`
    : ""
}

${
  scheduleRows
    ? `<h2>हप्ते वेळापत्रक (8-Day EMI Schedule)</h2>
<table><thead><tr><th>हप्ता</th><th>तारीख</th><th>रक्कम</th><th>स्थिती</th></tr></thead><tbody>${scheduleRows}</tbody></table>`
    : ""
}

<div class="sign">
  <div>अर्जदाराची सही (Borrower Sign):<br/><br/>______________________</div>
  <div>कुटुंब साक्षीदार सही:<br/><br/>______________________</div>
  <div>अधिकृत सही (${escapeHtml(company.name)}):<br/><br/>______________________</div>
</div>
<script>window.print();</script>
</body></html>`);
  popup.document.close();
}

export function printMarathiClosureUndertaking(params: {
  company: CompanySettings;
  customer?: Customer;
  customerName: string;
  loan: Loan;
}): void {
  const popup = window.open("", "_blank", "width=760,height=860");
  if (!popup) return;
  const { company, customer, customerName, loan } = params;
  const totalPaid = loan.rows.reduce(
    (sum, r) => sum + (r.paid ? r.amount : 0),
    0,
  );

  popup.document.write(`<!doctype html>
<html lang="mr"><head><meta charset="utf-8"><title>कर्ज समाप्ती व ना-हरकत हमीपत्र - ${escapeHtml(customerName)}</title>
<style>${BASE_PRINT_STYLE}</style></head><body>
${buildPrintHeader(company)}
<h2>कर्ज समाप्ती व कोणतीही तक्रार नसल्याचे हमीपत्र (Closure / No-Complaint Undertaking)</h2>
<div class="meta">
  <div><b>कर्जदाराचे नाव:</b> ${escapeHtml(customerName)}</div>
  <div><b>नोंदणी क्रमांक:</b> ${escapeHtml(customer?.registrationId ?? loan.uid)}</div>
  <div><b>कर्ज क्रमांक (Loan ID):</b> ${escapeHtml(loan.id)}</div>
  <div><b>मंजूर रक्कम:</b> ${formatInr(loan.principal)}</div>
  <div><b>एकूण जमा रक्कम:</b> ${formatInr(totalPaid)}</div>
  <div><b>हप्ते:</b> ${loan.rows.filter((r) => r.paid).length} / ${loan.rows.length} पूर्ण</div>
</div>
<div class="box">
  <b>हमीपत्र:</b><br/>
  मी <b>${escapeHtml(customerName)}</b> प्रमाणित करतो/करते की <b>${escapeHtml(company.name)}</b> कडून घेतलेल्या वरील कर्जाचे सर्व हप्ते व व्याज/दंड पूर्णपणे जमा झाले असून माझे कर्ज खाते बंद (Closed) झाले आहे.
  सदर कर्जाच्या व्यवहाराबाबत, आकारलेल्या शुल्काबाबत किंवा मोबाईल अ‍ॅप सेवांबाबत माझी <b>कोणतीही तक्रार वा दावा शिल्लक नाही</b> व भविष्यातही राहणार नाही.
</div>
<div class="sign">
  <div>कर्जदाराची सही (Borrower Sign):<br/><br/>______________________</div>
  <div>अधिकृत सही (${escapeHtml(company.name)}):<br/><br/>______________________</div>
</div>
<script>window.print();</script>
</body></html>`);
  popup.document.close();
}
