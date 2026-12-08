import type { donations } from '../db/schema'

type Donation = typeof donations.$inferSelect

// Trust/Center IDs are fixed for ISKCON Mangalore Dhananjaya trust.
const TRUST_ID = '108'
const CENTER_ID = '108'
const SITE_URL = 'https://iskconmangalore.org'

// SEVA_ID values are numeric IDs assigned by the DCC team and are not yet known.
// Fill them in once provided; SEVA_CODE is what Dhananjaya primarily matches on.
// TODO(DCC): confirm/replace these assumed codes and IDs with the official ones.
const SEVA_MAP: Record<string, { code: string; id: string }> = {
  'janmastami-annadana-seva': { code: 'ISKM-FST-JANMASHTAMI-ANNADANA', id: '' },
  janmashtami: { code: 'ISKM-FST-JANMASHTAMI', id: '' },
  'gaura-purnima': { code: 'ISKM-FST-GAURA-PURNIMA', id: '' },
  'nitya-annadanam': { code: 'ISKM-ANNADANA-NITYA', id: '' },
  goshala: { code: 'ISKM-GOSHALA-SEVA', id: '' },
  'goshala-seva': { code: 'ISKM-GOSHALA-SEVA', id: '' },
  'gita-distribution': { code: 'ISKM-LIT-GITA', id: '' },
  'kartik-maas': { code: 'ISKM-FST-KARTIK-MAAS', id: '' },
}

const DEFAULT_SEVA = { code: 'ISKM-GEN-GEN', id: '' }

export function resolveSeva(campaignSlug: string | undefined): { code: string; id: string } {
  if (!campaignSlug) return DEFAULT_SEVA
  return SEVA_MAP[campaignSlug] ?? DEFAULT_SEVA
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value
}

// Dhananjaya expects "YYYY-MM-DD HH:mm:ss"
function formatDateTime(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ')
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function buildTranXML(donation: Donation, campaignSlug: string | undefined): string {
  const seva = resolveSeva(campaignSlug)
  const addr = donation.donorAddress

  const addrLine1 = truncate(addr?.house || '', 40)
  const addrLine2 = truncate(addr?.street || '', 40)
  const addrLine3 = truncate(addr?.city || '', 40)
  const addrLine4 = truncate([addr?.state, addr?.pincode].filter(Boolean).join(' '), 40)
  const deliveryAddress = [addrLine1, addrLine2, addrLine3, addrLine4].filter(Boolean).join('|||')

  const now = new Date()
  const txTime = formatDateTime(now)
  const createdOn = formatDateTime(donation.createdAt)

  const el = (tag: string, value: string | number | null | undefined) =>
    `<${tag}>${escapeXml(value == null ? '' : String(value))}</${tag}>`

  return (
    '<ONLINE>' +
    '<TRANSACTION>' +
    el('TRANSACTION_ID', donation.razorpayPaymentId || donation.razorpayOrderId) +
    el('DONOR_ID', '') +
    el('NAME', truncate(donation.donorName, 40)) +
    el('MOBILE_NUMBER', donation.donorPhone) +
    el('EMAIL_ID', donation.donorEmail || '') +
    el('DELIVERY_ADDRESS', deliveryAddress) +
    el('DELIVERY_COUNTRY', 'India') +
    el('DELIVERY_STATE', addr?.state || '') +
    el('DELIVERY_CITY', addr?.city || '') +
    el('DELIVERY_PINCODE', addr?.pincode || '') +
    el('DONOR_PRAYER', donation.dedication || '') +
    el('DELIVERY_OPTION', 'N') +
    el('TRAN_AMOUNT', donation.amount.toFixed(2)) +
    el('IS_RECURRING', 'N') +
    el('IS_SUCCESSFUL', 'Y') +
    el('CREATED_ON', createdOn) +
    el('SETTLED_ON', txTime) +
    el('PROCESSED_ON', txTime) +
    el('RECEIVED_ON', txTime) +
    el('PG_MODE', 'Domestic') +
    '</TRANSACTION>' +
    '<BOOKING>' +
    el('SEVA_BOOKING_ID', donation.id) +
    el('TRANSACTION_ID', donation.razorpayPaymentId || donation.razorpayOrderId) +
    el('DONOR_ID', '') +
    el('SEVA_ID', seva.id) +
    el('SEVA_CODE', seva.code) +
    el('SEVA_DISPLAY_NAME', donation.sevaName) +
    el('SEVA_AMOUNT', donation.amount.toFixed(2)) +
    el('SEVA_DATE', formatDate(donation.createdAt)) +
    el('BENEFICIARY_NAME', '') +
    el('RELATIONSHIP', '') +
    el('OCCASSION', '') +
    el('RASHI', '') +
    el('NAKSHATRA', '') +
    el('GOTRA', '') +
    el('CENTER_ID', CENTER_ID) +
    el('TRUST_ID', TRUST_ID) +
    el('URL', SITE_URL) +
    el('CREATED_ON', createdOn) +
    '</BOOKING>' +
    '<PROFILE>' +
    el('DONOR_ID', '') +
    el('NAME', truncate(donation.donorName, 40)) +
    el('ADDR_LINE_1', addrLine1) +
    el('ADDR_LINE_2', addrLine2) +
    el('ADDR_LINE_3', addrLine3) +
    el('ADDR_LINE_4', addrLine4) +
    el('IS_RESIDENCE_ADDR', 'N') +
    el('PINCODE', addr?.pincode || '') +
    el('CITY', addr?.city || '') +
    el('STATE', addr?.state || '') +
    el('COUNTRY', 'India') +
    el('ADDR_TYPE', '') +
    el('NATIONALITY', 'I') +
    el('PAN_NUMBER', donation.donorPan || '') +
    el('MOBILE_NUMBER', donation.donorPhone) +
    el('SECONDARY_MOBILE_NUMBER', '') +
    el('EMAIL_ID', donation.donorEmail || '') +
    el('SECONDARY_EMAIL_ID', '') +
    el('GENDER', '') +
    el('DATE_OF_BIRTH', '') +
    el('USER_NAME', '') +
    el('PASSWORD', '') +
    el('IS_EMAIL_VERIFIED', 'N') +
    el('IS_MOBILE_VERIFIED', 'N') +
    el('LAST_PAID_DATE', '') +
    el('LAST_PAID_AMT', '') +
    el('MODIFIED', '') +
    el('CREATED_BY', 'Online') +
    el('CREATED_ON', createdOn) +
    el('MODIFIED_BY', 'Online') +
    el('MODIFIED_ON', txTime) +
    '</PROFILE>' +
    '</ONLINE>'
  )
}

interface DhananjayaResponse {
  successCode?: string
  message?: string
}

/**
 * Push a successful donation to the Dhananjaya seva accounting system.
 * Returns the parsed response; throws on HTTP/network failure.
 */
export async function sendSevaToDhananjaya(
  donation: Donation,
  campaignSlug: string | undefined,
  apiUrl: string,
  accessKey: string,
): Promise<DhananjayaResponse> {
  const tranXML = buildTranXML(donation, campaignSlug)

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessKey, tranXML }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Dhananjaya API error (${res.status}): ${body}`)
  }

  const result = (await res.json()) as DhananjayaResponse
  console.log(
    `[Dhananjaya] donation ${donation.id} (${donation.razorpayPaymentId}): successCode=${result.successCode} message=${result.message}`,
  )
  if (result.successCode !== 'Y') {
    console.error(`[Dhananjaya] sync rejected for donation ${donation.id}: ${result.message}`)
  }
  return result
}
