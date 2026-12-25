// Readings of the three sample contracts by openai/gpt-oss-120b, returned by this app's own
// /api/read on 25 December 2026, so the samples work without the AI. Only "source" was changed.
// They are readings that came out right, not a measure of accuracy: another run on the fibre plan
// filed the router charge under the wrong type, and the app marked it "check".
export const SAVED_READINGS = {
  "tenancy": {
    "title": "Tenancy Agreement",
    "kind": "tenancy",
    "currency": "RM",
    "facts": {
      "term_months": {
        "value": 24,
        "quote": "The tenancy is for a fixed term of 24 months"
      },
      "monthly_amount": {
        "value": 1800,
        "quote": "monthly rent of RM 1,800"
      },
      "deposit": {
        "value": 3600,
        "quote": "security deposit of RM 3,600"
      }
    },
    "rules": [
      {
        "id": "r1",
        "label": "Lock-in compensation",
        "type": "monthly_multiple",
        "amount": 0,
        "multiple": 2,
        "percent": 0,
        "over_months": 0,
        "from_month": 0,
        "to_month": 12,
        "quote": "the Tenant shall pay the Landlord 2 months' rent as agreed compensation",
        "plain": "Pay two months' rent if you leave before 12 months.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r2",
        "label": "Notice payment",
        "type": "notice",
        "amount": 0,
        "multiple": 2,
        "percent": 0,
        "over_months": 0,
        "from_month": 0,
        "to_month": 0,
        "quote": "the Tenant shall pay 2 months' rent in lieu of notice",
        "plain": "Pay two months' rent instead of notice.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r3",
        "label": "Re-letting fee",
        "type": "fixed",
        "amount": 500,
        "multiple": 0,
        "percent": 0,
        "over_months": 0,
        "from_month": 0,
        "to_month": 0,
        "quote": "the Tenant shall pay RM 500 towards the agent's cost of finding a new tenant",
        "plain": "Pay RM 500 if you leave early.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r4",
        "label": "Deposit forfeiture",
        "type": "deposit",
        "amount": 0,
        "multiple": 0,
        "percent": 100,
        "over_months": 0,
        "from_month": 0,
        "to_month": 12,
        "quote": "100% of the security deposit shall be forfeited to the Landlord",
        "plain": "Lose entire security deposit if you leave within first year.",
        "status": "verified",
        "enabled": true
      }
    ],
    "unclear": [
      {
        "quote": "The Tenant shall bear all reasonable reinstatement costs as determined by the Landlord upon vacating the Premises",
        "why": "Landlord can charge unspecified reinstatement costs when you move out."
      }
    ],
    "rejected": 0,
    "source": "saved",
    "model": "openai/gpt-oss-120b"
  },
  "job": {
    "title": "Training Bond Agreement",
    "kind": "job",
    "currency": "RM",
    "facts": {
      "term_months": {
        "value": 24,
        "quote": "Bond Period. In return for the training below, the Employee agrees to stay in the Company's service for 24 months"
      },
      "monthly_amount": {
        "value": 3200,
        "quote": "basic salary of RM 3,200 per month"
      },
      "deposit": {
        "value": 0,
        "quote": ""
      }
    },
    "rules": [
      {
        "id": "r1",
        "label": "Training cost repayment",
        "type": "prorated",
        "amount": 12000,
        "multiple": 0,
        "percent": 0,
        "over_months": 24,
        "from_month": 0,
        "to_month": 0,
        "quote": "repay the training cost of RM 12,000, reduced in equal monthly parts over 24 months of completed service.",
        "plain": "Employee must repay the training cost, decreasing each month of service.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r2",
        "label": "Sign-on bonus repayment",
        "type": "fixed",
        "amount": 3000,
        "multiple": 0,
        "percent": 0,
        "over_months": 0,
        "from_month": 0,
        "to_month": 12,
        "quote": "return the full sign-on bonus of RM 3,000 if the Employee resigns before completing 12 months of the Bond Period.",
        "plain": "Employee must return the sign-on bonus if they leave before 12 months.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r3",
        "label": "Agreed damages",
        "type": "fixed",
        "amount": 5000,
        "multiple": 0,
        "percent": 0,
        "over_months": 0,
        "from_month": 0,
        "to_month": 12,
        "quote": "If the Employee resigns before completing 12 months of the Bond Period, the Employee shall also pay RM 5,000 as agreed damages for the cost of hiring a replacement.",
        "plain": "Employee must pay agreed damages if they leave before 12 months.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r4",
        "label": "Notice in lieu",
        "type": "notice",
        "amount": 0,
        "multiple": 2,
        "percent": 0,
        "over_months": 0,
        "from_month": 0,
        "to_month": 0,
        "quote": "shall pay the Company 2 months' salary in lieu of notice.",
        "plain": "Employee must pay two months' salary if they quit without notice.",
        "status": "verified",
        "enabled": true
      }
    ],
    "unclear": [
      {
        "quote": "The Company may also recover any other incidental expenses connected with the training as it considers appropriate.",
        "why": "It could cost the employee but the amount or method is not specified."
      }
    ],
    "rejected": 0,
    "source": "saved",
    "model": "openai/gpt-oss-120b"
  },
  "fibre": {
    "title": "HOME FIBRE SERVICE AGREEMENT",
    "kind": "subscription",
    "currency": "RM",
    "facts": {
      "term_months": {
        "value": 24,
        "quote": "The Customer agrees to subscribe for a minimum of 24 months from the activation date",
        "check": false
      },
      "monthly_amount": {
        "value": 159,
        "quote": "The Customer shall pay a monthly fee of RM 159, billed in advance",
        "check": false
      },
      "deposit": {
        "value": 0,
        "quote": ""
      }
    },
    "rules": [
      {
        "id": "r1",
        "label": "Year One Termination",
        "type": "remaining_months",
        "amount": 0,
        "multiple": 0,
        "percent": 100,
        "over_months": 0,
        "from_month": 0,
        "to_month": 12,
        "quote": "If the Customer cancels before completing 12 months, the Customer shall pay 100% of the monthly fee for every month left in the Contract Period.",
        "plain": "Pay full monthly fee for each remaining month if you cancel before 12 months.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r2",
        "label": "Year Two Termination",
        "type": "remaining_months",
        "amount": 0,
        "multiple": 0,
        "percent": 30,
        "over_months": 0,
        "from_month": 12,
        "to_month": 24,
        "quote": "If the Customer cancels after completing 12 months, the Customer shall pay 30% of the monthly fee for every month left in the Contract Period.",
        "plain": "Pay 30% of monthly fee for each remaining month after 12 months.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r3",
        "label": "Installation Charge",
        "type": "fixed",
        "amount": 400,
        "multiple": 0,
        "percent": 0,
        "over_months": 0,
        "from_month": 0,
        "to_month": 12,
        "quote": "The installation charge of RM 400 becomes payable if the Customer cancels before completing 12 months.",
        "plain": "Pay RM400 installation fee if you cancel before 12 months.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r4",
        "label": "Router Depreciation",
        "type": "prorated",
        "amount": 480,
        "multiple": 0,
        "percent": 0,
        "over_months": 24,
        "from_month": 0,
        "to_month": 24,
        "quote": "The router is supplied at a value of RM 480, and on cancellation the Customer shall pay that value less an equal monthly reduction over 24 months.",
        "plain": "Pay the router value reduced equally over the contract if you cancel.",
        "status": "verified",
        "enabled": true
      },
      {
        "id": "r5",
        "label": "Notice Charge",
        "type": "notice",
        "amount": 0,
        "multiple": 1,
        "percent": 0,
        "over_months": 0,
        "from_month": 0,
        "to_month": 0,
        "quote": "The Customer shall give written notice of any cancellation during the Contract Period, failing which 1 month's fee shall be charged in lieu of notice.",
        "plain": "Pay one month’s fee if you give no notice.",
        "status": "verified",
        "enabled": true
      }
    ],
    "unclear": [
      {
        "quote": "Rimba may impose an administrative charge at its prevailing rate when an account is closed.",
        "why": "Could cost money on cancellation but the amount is not specified."
      }
    ],
    "rejected": 0,
    "source": "saved",
    "model": "openai/gpt-oss-120b"
  }
};
