import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Gift } from 'lucide-react'
import { Helmet } from 'react-helmet-async'
import { Link } from 'react-router-dom'
import DonateModal from '@/components/donations/DonateModal'
import type { DonateModalFormValues } from '@/components/donations/DonateModal'
import BlessingsSuccessScreen from '@/components/donations/BlessingsSuccessScreen'
import type { DonorInfo } from '@/components/donations/BlessingsSuccessScreen'
import banner from '@/assets/ekadasi/ekadasi.png'
import Button from '@/components/ui/Button'
import Container from '@/components/ui/Container'
import { useRazorpay } from '@/hooks/useRazorpay'
import { createOrder, verifyPayment } from '@/services/donationService'
import { ApiHttpError } from '@/services/api'
import { formatCurrency } from '@/utils/formatCurrency'
import { cn } from '@/utils/cn'
import { trackLandingPageView, trackInitiateCheckout, trackPurchase, trackPaymentFailed } from '@/utils/metaPixel'

// TODO: Create this donation_campaigns row in the backend (title must be 'Vaikunta Ekadashi',
// since the server uses the campaign title as the seva name on the donation and receipt)
const CAMPAIGN_ID = 11
const SEVA_NAME = 'Vaikunta Ekadashi'

// Seva list and preset amounts follow the ISKCON Bangalore Vaikuntha Ekadashi page
const SEVAS = [
  { id: 'tulasi-archana', name: 'Tulasi Archana Seva', presets: [1500, 1000, 750, 500] },
  { id: 'vaikuntha-dwara', name: 'Vaikuntha Dwara Puja', presets: [5000, 2500, 1000, 750] },
  { id: 'laddu-prasada', name: 'Laddu Prasada Seva', presets: [10000, 5000, 2500, 1000] },
  { id: 'srivari-abhisheka', name: 'Srivari Abhisheka', presets: [25000, 20000, 10000, 5000] },
  { id: 'annadana', name: 'Annadana Seva', presets: [10000, 5000, 2500, 1000] },
  { id: 'vastra-alankara', name: 'Vastra Alankara Seva', presets: [15000, 10000, 5000, 2500] },
  { id: 'srivari-hundi', name: 'Srivari Hundi Seva', presets: [15000, 10000, 5000, 2500] },
] as const

const formatRupees = (amount: number) => formatCurrency(amount, { maximumFractionDigits: 0 })

type RazorpayHandlerResponseSimple = {
  razorpay_order_id?: string
  razorpay_payment_id?: string
  razorpay_signature?: string
}

export default function VaikunthaEkadashiSevaPage() {
  const razorpay = useRazorpay()
  // sevaId -> amount as typed or picked (string so the custom input can be edited freely)
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [want80G, setWant80G] = useState(false)
  const [wantMahaPrasadam, setWantMahaPrasadam] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [blessings, setBlessings] = useState<{
    receiptNumber: string
    amount: number
    donorInfo: DonorInfo
  } | null>(null)

  const selectedSevas = useMemo(
    () =>
      SEVAS.filter((s) => s.id in amounts).map((s) => {
        const value = Math.round(Number(amounts[s.id]))
        return { ...s, amount: Number.isFinite(value) && value >= 1 ? value : 0 }
      }),
    [amounts],
  )
  const donateAmount = selectedSevas.reduce((sum, s) => sum + s.amount, 0)
  const allAmountsFilled = selectedSevas.length > 0 && selectedSevas.every((s) => s.amount > 0)
  const sevaSummary = selectedSevas.map((s) => `${s.name} ${formatRupees(s.amount)}`).join(', ')

  useEffect(() => {
    trackLandingPageView(SEVA_NAME)
  }, [])

  const toggleSeva = (id: string) => {
    setAmounts((prev) => {
      if (id in prev) {
        const rest = { ...prev }
        delete rest[id]
        return rest
      }
      return { ...prev, [id]: '' }
    })
  }

  const setSevaAmount = (id: string, value: string) => {
    setAmounts((prev) => ({ ...prev, [id]: value.replace(/\D/g, '') }))
  }

  const handleOpenDonateModal = useCallback(() => {
    setModalOpen(true)
    trackInitiateCheckout(donateAmount, SEVA_NAME, 'ekadashi')
  }, [donateAmount])

  const handleModalSubmit = useCallback(
    async (values: DonateModalFormValues) => {
      setIsSubmitting(true)
      try {
        await razorpay.reload()

        const amount = Math.round(donateAmount)
        const donorName = values.fullName.trim()
        const panNormalized = values.pan?.trim() ? values.pan.trim().toUpperCase() : undefined
        const donorAddress = {
          house: values.house?.trim() || undefined,
          street: values.street?.trim() || undefined,
          city: values.city?.trim() || undefined,
          state: values.state?.trim() || undefined,
          pincode: values.pincode?.trim() || undefined,
        }
        const donorEmail = (values.email ?? '').trim()

        // Seva breakdown and donor preferences are stored on the donation so the temple can fulfil them
        const dedication = [
          `Sevas: ${sevaSummary}`,
          want80G ? '80G certificate requested' : null,
          wantMahaPrasadam ? 'Maha prasadam requested' : null,
        ]
          .filter(Boolean)
          .join(' | ')

        const order = await createOrder({
          campaignId: CAMPAIGN_ID,
          amount,
          donorEmail,
          donorName,
          donorPhone: values.phone.trim(),
          donorPAN: panNormalized,
          donorAddress,
          dedication,
        })

        await new Promise<void>((resolvePromise, rejectPromise) => {
          void razorpay
            .openPayment(order, {
              donorName,
              donorEmail,
              donorPhone: values.phone.trim(),
              description: SEVA_NAME,
              themeColor: '#6D071A',
              onSuccess(response: RazorpayHandlerResponseSimple) {
                void (async () => {
                  try {
                    if (
                      typeof response.razorpay_order_id !== 'string' ||
                      typeof response.razorpay_payment_id !== 'string' ||
                      typeof response.razorpay_signature !== 'string'
                    ) {
                      rejectPromise(new Error('invalid razorpay response'))
                      return
                    }

                    const donation = await verifyPayment({
                      razorpay_order_id: response.razorpay_order_id,
                      razorpay_payment_id: response.razorpay_payment_id,
                      razorpay_signature: response.razorpay_signature,
                    })

                    trackPurchase(amount, SEVA_NAME, donation.receiptNumber, 'ekadashi')

                    setModalOpen(false)
                    setAmounts({})
                    setBlessings({
                      receiptNumber: donation.receiptNumber,
                      amount,
                      donorInfo: {
                        name: donorName,
                        email: donorEmail || undefined,
                        phone: values.phone.trim(),
                        pan: panNormalized,
                        address: donorAddress,
                      },
                    })
                    resolvePromise()
                  } catch (error: unknown) {
                    console.error('[DonateModal] verify failed', error)
                    trackPaymentFailed(amount, SEVA_NAME, error instanceof Error ? error.message : 'Unknown error')
                    rejectPromise(error instanceof Error ? error : new Error('verify failed'))
                  }
                })()
              },
              onFailure(reason: unknown) {
                trackPaymentFailed(amount, SEVA_NAME, reason instanceof Error ? reason.message : 'Payment dismissed')
                rejectPromise(reason instanceof Error ? reason : new Error('payment dismissed'))
              },
            })
            .catch((error: unknown) => {
              trackPaymentFailed(amount, SEVA_NAME, error instanceof Error ? error.message : 'Checkout bootstrap failed')
              rejectPromise(error instanceof Error ? error : new Error('checkout bootstrap failed'))
            })
        })
      } catch (error) {
        const message =
          error instanceof ApiHttpError
            ? error.message
            : error instanceof Error
              ? error.message
              : 'Something went wrong. Please try again.'
        console.error('[DonateModal] error', message, error)
        trackPaymentFailed(donateAmount, SEVA_NAME, message)
        alert(message)
      } finally {
        setIsSubmitting(false)
      }
    },
    [donateAmount, razorpay, sevaSummary, want80G, wantMahaPrasadam],
  )

  return (
    <>
      <Helmet>
        <title>Sri Vaikuntha Ekadashi 2026 · ISKCON Mangalore</title>
        <meta
          name="description"
          content="Offer seva on Sri Vaikuntha Ekadashi, 20 December 2026, at ISKCON Mangalore — Tulasi archana, Vaikuntha Dwara puja, abhisheka, annadana and more."
        />
      </Helmet>

      <section className="relative w-full h-[50vh] bg-white overflow-hidden">
        <iframe
          src="https://www.youtube.com/embed/5lyEHJ-OsQw?autoplay=1&mute=1&loop=1&playlist=5lyEHJ-OsQw&controls=0&rel=0"
          title="Sri Vaikuntha Ekadashi · 20 December 2026"
          className="absolute inset-0 w-full h-full"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </section>

      <section className="bg-cream py-12 lg:py-16">
        <Container size="xl">
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="space-y-4 leading-relaxed text-peacock-900/85"
            >
              <h1 className="font-heading text-3xl font-bold text-maroon sm:text-4xl">Sri Vaikuntha Ekadashi</h1>
              <p className="font-semibold text-saffron">Sunday, 20 December 2026</p>
              <p>
                It is said that on Vaikuntha Ekadashi, Lord Vishnu Himself stands at the entrance of His temple. Anyone
                who serves the Lord on this day with even a little faith is blessed with entry into Vaikuntha, His
                eternal spiritual abode.
              </p>
              <p>
                At ISKCON Mangalore, Sri Sri Krishna Balaram will receive an elaborate abhishekam in the morning,
                followed by many other special sevas throughout the day.
              </p>
              <p>
                Offer your seva and be blessed with the divine grace of the Lord. You can also receive maha prasadam
                from the temple at your home.
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="rounded-3xl border-2 border-gold-400/35 bg-gradient-to-br from-maroon via-peacock-950 to-maroon p-5 text-white shadow-xl sm:p-8"
            >
              <h2 className="text-center font-heading text-3xl font-bold text-gold-200">Donation Details</h2>

              <div className="mt-6 space-y-4">
                {SEVAS.map((seva) => {
                  const checked = seva.id in amounts
                  const value = amounts[seva.id] ?? ''
                  return (
                    <div key={seva.id}>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => toggleSeva(seva.id)}
                          className="flex flex-1 items-center gap-3 text-left"
                        >
                          <span
                            className={cn(
                              'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition',
                              checked ? 'border-gold-400 bg-gold-400 text-maroon' : 'border-white/70 bg-white/10',
                            )}
                          >
                            {checked && <Check className="h-4 w-4" strokeWidth={3} />}
                          </span>
                          <span className="font-heading text-lg text-cream">{seva.name}</span>
                        </button>
                        {checked && (
                          <input
                            type="text"
                            inputMode="numeric"
                            value={value}
                            onChange={(e) => setSevaAmount(seva.id, e.target.value)}
                            placeholder="₹ Enter Amount"
                            aria-label={`${seva.name} amount`}
                            className="w-40 rounded-full border-2 border-transparent bg-white px-4 py-2 text-sm text-peacock-900 outline-none focus:border-gold-400"
                          />
                        )}
                      </div>
                      {checked && (
                        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {seva.presets.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setSevaAmount(seva.id, String(preset))}
                              className={cn(
                                'rounded-full border-2 py-2 text-sm font-semibold transition',
                                value === String(preset)
                                  ? 'border-gold-400 bg-gold-400 text-maroon'
                                  : 'border-transparent bg-white text-peacock-900 hover:border-gold-400',
                              )}
                            >
                              {formatRupees(preset)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              <p className="mt-8 text-sm text-white/85">
                By continuing, you are agreeing to{' '}
                <Link to="/terms-and-conditions" className="text-gold-200 underline">
                  Terms of Use
                </Link>{' '}
                and{' '}
                <Link to="/privacy-policy" className="text-gold-200 underline">
                  Privacy Policy
                </Link>
              </p>

              <div className="mt-5 space-y-3 text-sm">
                <label className="flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={want80G}
                    onChange={(e) => setWant80G(e.target.checked)}
                    className="h-4 w-4 accent-gold-400"
                  />
                  I would like to receive 80(G) Certificate
                </label>
                <label className="flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={wantMahaPrasadam}
                    onChange={(e) => setWantMahaPrasadam(e.target.checked)}
                    className="h-4 w-4 accent-gold-400"
                  />
                  I would like to receive Maha prasadam (Only within India)
                </label>
              </div>

              <div className="mt-8 text-center">
                {selectedSevas.length > 0 && (
                  <p className="mb-3 text-gold-100/90">
                    {selectedSevas.length} {selectedSevas.length === 1 ? 'Seva' : 'Sevas'} added
                    {donateAmount > 0 && <> · <span className="font-bold text-gold-200">{formatRupees(donateAmount)}</span></>}
                  </p>
                )}
                <Button
                  variant="secondary"
                  size="xl"
                  onClick={handleOpenDonateModal}
                  disabled={!allAmountsFilled}
                  className="bg-gradient-to-r from-gold-400 via-saffron to-gold-400 font-bold text-maroon hover:from-gold-400/90 hover:to-gold-400/90"
                >
                  <Gift className="mr-2 h-6 w-6" />
                  Donate
                </Button>
                <p className="mt-4 text-sm text-white/70">Avail 80G tax exemption on your donation.</p>
              </div>
            </motion.div>
          </div>
        </Container>
      </section>

      <DonateModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        amount={donateAmount}
        sevaName={SEVA_NAME}
        sevaType={`${selectedSevas.length} ${selectedSevas.length === 1 ? 'Seva' : 'Sevas'}`}
        onSubmit={handleModalSubmit}
        isSubmitting={isSubmitting}
      />

      {blessings && (
        <BlessingsSuccessScreen
          amount={blessings.amount}
          receiptNumber={blessings.receiptNumber}
          campaignTitle={SEVA_NAME}
          donorInfo={blessings.donorInfo}
          onClose={() => setBlessings(null)}
        />
      )}
    </>
  )
}
