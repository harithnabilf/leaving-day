// Three fictional contracts written for this demo. Every name, address and price is invented.
// byHand is a reading written without the model; the tests use it to check the saved AI reading.
import { SAVED_READINGS } from './saved-readings.js';

const rule = (id, label, type, numbers, from_month, to_month, quote, plain) => ({
  id, label, type, amount: 0, multiple: 0, percent: 0, over_months: 0, ...numbers,
  from_month, to_month, quote, plain, status: 'verified', enabled: true,
});

const saved = (title, kind, facts, rules, unclear) => ({
  title, kind, currency: 'RM', facts, rules, unclear, rejected: 0, source: 'saved', model: 'written by the coding agent, not by gpt-oss',
});

const tenancyText = `TENANCY AGREEMENT

This Agreement is made between Seri Kenanga Homes Sdn. Bhd. (the "Landlord") and Farhan Iskandar bin Roslan (the "Tenant") for the apartment at Unit B-12-07, Residensi Kenanga Biru, Petaling Jaya, Selangor (the "Premises").

1. Term. The tenancy is for a fixed term of 24 months starting on 1 March 2026 (the "Term").

2. Rent. The Tenant shall pay a monthly rent of RM 1,800 in advance on or before the 7th day of each month.

3. Security Deposit. On signing, the Tenant shall pay the Landlord a security deposit of RM 3,600. The deposit is not to be used to set off the last months' rent.

4. Use. The Premises shall be used as a private residence only. The Tenant shall not sublet any room without the Landlord's written consent.

5. Utilities. The Tenant shall pay the electricity, water and internet bills for the Premises directly to the providers.

6. Lock-in Period. If the Tenant ends this Agreement before completing 12 months of the Term, the Tenant shall pay the Landlord 2 months' rent as agreed compensation.

7. Forfeiture. If the Tenant leaves during the first 12 months, 100% of the security deposit shall be forfeited to the Landlord. After that period the deposit shall be refunded, free of interest, within 30 days of the return of the keys.

8. Notice. The Tenant shall give written notice before leaving early at any point in the Term, failing which the Tenant shall pay 2 months' rent in lieu of notice.

9. Re-letting Fee. If the Tenant leaves at any time before the Term ends, the Tenant shall pay RM 500 towards the agent's cost of finding a new tenant.

10. Reinstatement. The Tenant shall bear all reasonable reinstatement costs as determined by the Landlord upon vacating the Premises.

11. Stamp Duty. The stamp duty on this Agreement shall be borne by the Tenant.

12. Governing Law. This Agreement is governed by the laws of Malaysia.`;

const jobText = `TRAINING BOND AGREEMENT

This Agreement is made between Langkasuka Digital Sdn. Bhd. (the "Company") and Tan Wei Shan (the "Employee"), and is to be read together with the Employee's letter of appointment as a Junior Data Engineer.

1. Bond Period. In return for the training below, the Employee agrees to stay in the Company's service for 24 months from the date the training starts (the "Bond Period").

2. Salary. The Company shall pay the Employee a basic salary of RM 3,200 per month, less EPF, SOCSO and income tax deductions.

3. Training. The Company shall sponsor the Employee for the Cloud Data Professional Programme in Cyberjaya, including course, examination and lodging fees.

4. Repayment of Training Cost. If the Employee resigns during the Bond Period, the Employee shall repay the training cost of RM 12,000, reduced in equal monthly parts over 24 months of completed service.

5. Sign-on Bonus. The Employee shall return the full sign-on bonus of RM 3,000 if the Employee resigns before completing 12 months of the Bond Period.

6. Agreed Damages. If the Employee resigns before completing 12 months of the Bond Period, the Employee shall also pay RM 5,000 as agreed damages for the cost of hiring a replacement.

7. Notice. An Employee who resigns during the Bond Period without serving written notice shall pay the Company 2 months' salary in lieu of notice.

8. Other Expenses. The Company may also recover any other incidental expenses connected with the training as it considers appropriate.

9. Confidentiality. The Employee shall keep the Company's client data and source code confidential during and after employment.

10. Performance. The bond does not guarantee employment, promotion or a salary increment, and the Employee remains subject to the Company's policies.

11. Governing Law. This Agreement is governed by the laws of Malaysia and the parties submit to the courts of Kuala Lumpur.`;

const fibreText = `HOME FIBRE SERVICE AGREEMENT

This Agreement is made between Rimba Fibre Sdn. Bhd. ("Rimba") and Kavitha a/p Subramaniam (the "Customer") for the RimbaHome 500Mbps plan at the Customer's home in Ipoh, Perak.

1. Contract Period. The Customer agrees to subscribe for a minimum of 24 months from the activation date (the "Contract Period").

2. Monthly Fee. The Customer shall pay a monthly fee of RM 159, billed in advance. The fee includes the Wi-Fi 6 router and standard support.

3. Installation. Rimba waives its standard installation charge, provided the Customer remains subscribed as set out in Clause 6.

4. Early Termination, Year One. If the Customer cancels before completing 12 months, the Customer shall pay 100% of the monthly fee for every month left in the Contract Period.

5. Early Termination, Year Two. If the Customer cancels after completing 12 months, the Customer shall pay 30% of the monthly fee for every month left in the Contract Period.

6. Waived Installation. The installation charge of RM 400 becomes payable if the Customer cancels before completing 12 months.

7. Router. The router is supplied at a value of RM 480, and on cancellation the Customer shall pay that value less an equal monthly reduction over 24 months.

8. Notice. The Customer shall give written notice of any cancellation during the Contract Period, failing which 1 month's fee shall be charged in lieu of notice.

9. Administrative Charges. Rimba may impose an administrative charge at its prevailing rate when an account is closed.

10. Service Level. Rimba aims to restore any reported fault within 24 hours. Speeds shown are best effort and may vary with Wi-Fi conditions.

11. Moving Home. The Customer may move the service to a new address where Rimba has coverage, and the Contract Period continues unchanged.

12. Governing Law. This Agreement is governed by the laws of Malaysia.`;

const CONTRACTS = [
  {
    id: 'tenancy',
    name: 'Apartment tenancy',
    blurb: 'Two years at RM 1,800 a month, with a 12-month lock-in.',
    text: tenancyText,
    byHand: saved('Tenancy agreement', 'tenancy', {
      term_months: { value: 24, quote: 'The tenancy is for a fixed term of 24 months' },
      monthly_amount: { value: 1800, quote: 'a monthly rent of RM 1,800' },
      deposit: { value: 3600, quote: 'a security deposit of RM 3,600' },
    }, [
      rule('r1', 'Lock-in penalty', 'monthly_multiple', { multiple: 2 }, 0, 12,
        "If the Tenant ends this Agreement before completing 12 months of the Term, the Tenant shall pay the Landlord 2 months' rent as agreed compensation.",
        'Leave in the first 12 months and you pay two months of rent as a penalty.'),
      rule('r2', 'Deposit forfeited', 'deposit', { percent: 100 }, 0, 12,
        'If the Tenant leaves during the first 12 months, 100% of the security deposit shall be forfeited to the Landlord.',
        'Leave in the first 12 months and the landlord keeps your whole deposit.'),
      rule('r3', 'Rent in lieu of notice', 'notice', { multiple: 2 }, 0, 0,
        "failing which the Tenant shall pay 2 months' rent in lieu of notice.",
        'Leave early without written notice and you pay two more months of rent.'),
      rule('r4', 'Re-letting fee', 'fixed', { amount: 500 }, 0, 0,
        "If the Tenant leaves at any time before the Term ends, the Tenant shall pay RM 500 towards the agent's cost of finding a new tenant.",
        'Leave any time before the end and you pay a flat fee for finding the next tenant.'),
    ], [
      { quote: 'The Tenant shall bear all reasonable reinstatement costs as determined by the Landlord',
        why: 'No price or limit is given, and the landlord alone decides what is reasonable.' },
    ]),
  },
  {
    id: 'job',
    name: 'Job training bond',
    blurb: 'A RM 12,000 course that ties you to the job for 24 months.',
    text: jobText,
    byHand: saved('Training bond agreement', 'job', {
      term_months: { value: 24, quote: "the Employee agrees to stay in the Company's service for 24 months" },
      monthly_amount: { value: 3200, quote: 'a basic salary of RM 3,200 per month' },
      deposit: { value: 0, quote: '' },
    }, [
      rule('r1', 'Training cost', 'prorated', { amount: 12000, over_months: 24 }, 0, 0,
        'the Employee shall repay the training cost of RM 12,000, reduced in equal monthly parts over 24 months of completed service.',
        'You repay the course fee, and it shrinks a little for each month you stay.'),
      rule('r2', 'Sign-on bonus returned', 'fixed', { amount: 3000 }, 0, 12,
        'The Employee shall return the full sign-on bonus of RM 3,000 if the Employee resigns before completing 12 months of the Bond Period.',
        'Resign in the first 12 months and you give back the whole sign-on bonus.'),
      rule('r3', 'Agreed damages', 'fixed', { amount: 5000 }, 0, 12,
        'If the Employee resigns before completing 12 months of the Bond Period, the Employee shall also pay RM 5,000 as agreed damages',
        'Resign in the first 12 months and you also pay a flat sum for hiring your replacement.'),
      rule('r4', 'Salary in lieu of notice', 'notice', { multiple: 2 }, 0, 0,
        "An Employee who resigns during the Bond Period without serving written notice shall pay the Company 2 months' salary in lieu of notice.",
        'Resign without serving notice and you pay two months of salary.'),
    ], [
      { quote: 'The Company may also recover any other incidental expenses connected with the training as it considers appropriate',
        why: 'The company can add costs here without naming them or setting a limit.' },
    ]),
  },
  {
    id: 'fibre',
    name: '24-month fibre plan',
    blurb: 'RM 159 a month, with a "free" installation and router.',
    text: fibreText,
    byHand: saved('Home fibre service agreement', 'subscription', {
      term_months: { value: 24, quote: 'The Customer agrees to subscribe for a minimum of 24 months' },
      monthly_amount: { value: 159, quote: 'a monthly fee of RM 159' },
      deposit: { value: 0, quote: '' },
    }, [
      rule('r1', 'Remaining fees, year one', 'remaining_months', { percent: 100 }, 0, 12,
        'If the Customer cancels before completing 12 months, the Customer shall pay 100% of the monthly fee for every month left in the Contract Period.',
        'Cancel in the first 12 months and you still pay every month left on the plan.'),
      rule('r2', 'Remaining fees, year two', 'remaining_months', { percent: 30 }, 12, 0,
        'If the Customer cancels after completing 12 months, the Customer shall pay 30% of the monthly fee for every month left in the Contract Period.',
        'Cancel in the second year and you pay 30% of each month left on the plan.'),
      rule('r3', 'Installation charge', 'fixed', { amount: 400 }, 0, 12,
        'The installation charge of RM 400 becomes payable if the Customer cancels before completing 12 months.',
        'The free installation is charged after all if you cancel in the first 12 months.'),
      rule('r4', 'Router', 'prorated', { amount: 480, over_months: 24 }, 0, 0,
        'The router is supplied at a value of RM 480, and on cancellation the Customer shall pay that value less an equal monthly reduction over 24 months.',
        'You pay off what is left of the router, which drops a little each month.'),
      rule('r5', 'Fee in lieu of notice', 'notice', { multiple: 1 }, 0, 0,
        "failing which 1 month's fee shall be charged in lieu of notice.",
        'Cancel without written notice and you pay one more monthly fee.'),
    ], [
      { quote: 'Rimba may impose an administrative charge at its prevailing rate when an account is closed',
        why: 'The rate is not stated, so you cannot know this charge before you cancel.' },
    ]),
  },
];

export const SAMPLES = CONTRACTS.map((c) => ({ ...c, reading: SAVED_READINGS[c.id] }));
