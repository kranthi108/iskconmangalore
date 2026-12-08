import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronDown, Gift, Plus, UtensilsCrossed } from 'lucide-react'
import { Helmet } from 'react-helmet-async'
import { Link } from 'react-router-dom'
import DonateModal from '@/components/donations/DonateModal'
import type { DonateModalFormValues } from '@/components/donations/DonateModal'
import BlessingsSuccessScreen from '@/components/donations/BlessingsSuccessScreen'
import type { DonorInfo } from '@/components/donations/BlessingsSuccessScreen'
import heroImg from '@/assets/prasadamdistibution.JPG'
import Button from '@/components/ui/Button'
import Container from '@/components/ui/Container'
import SectionHeading from '@/components/ui/SectionHeading'
import { useRazorpay } from '@/hooks/useRazorpay'
import { createOrder, verifyPayment } from '@/services/donationService'
import { ApiHttpError } from '@/services/api'
import { formatCurrency } from '@/utils/formatCurrency'
import { cn } from '@/utils/cn'
import { trackLandingPageView, trackInitiateCheckout, trackPurchase, trackPaymentFailed } from '@/utils/metaPixel'

// TODO: Create this donation_campaigns row in the backend (title must be 'Annadana Seva',
// since the server uses the campaign title as the seva name on the donation and receipt)
const CAMPAIGN_ID = 12
const SEVA_NAME = 'Annadana Seva'
const PRICE_PER_PLATE = 50

// Sevas offered in the "Select Seva" dropdown; thali packs are priced per plate
const SEVA_OPTIONS = [
  { id: 'annadana', label: 'Annadana Seva', amount: null },
  ...[11, 21, 51, 101, 201].map((plates) => ({
    id: `thali-${plates}`,
    label: `${plates} Thali`,
    amount: plates * PRICE_PER_PLATE,
  })),
]
const THALI_OPTIONS = SEVA_OPTIONS.filter((o) => o.amount !== null) as Array<{ id: string; label: string; amount: number }>
const PRESET_AMOUNTS = [27500, 11000, 5100, 2500, 1100, 550]

const SLOKAS = [
  {
    text: 'अन्नं विना न जीवन्ति प्राणिनः पृथिवीतले।\nतस्मादन्नप्रदातारो जीवदातार एव ते॥',
    translation: 'No living being on earth can live without food. Those who give food are therefore truly givers of life.',
  },
  {
    text: 'अन्नदानं परं पुण्यं अन्नं हि प्राणधारणम्।\nतस्मात् सर्वप्रयत्नेन अन्नदानं सदाचरेत्॥',
    translation: 'Giving food is the highest merit, for food sustains life. So one should always offer annadana with every effort.',
  },
]

const FAQS = [
  {
    q: 'Will I get a donation receipt?',
    a: 'Yes. As soon as your payment is confirmed, a receipt is sent to your WhatsApp number. Add your PAN in the donation form to receive an 80G tax receipt.',
  },
  {
    q: 'What is Annadana Seva?',
    a: 'Annadana is the offering of sanctified food (prasadam) to devotees, pilgrims and visitors. At ISKCON Mangalore, prasadam is first offered to Sri Sri Krishna Balaram and then served to all who come.',
  },
  {
    q: 'Can I choose my own amount?',
    a: 'Yes. Pick any number of thalis, or enter any amount you wish to offer.',
  },
]

const formatRupees = (amount: number) => formatCurrency(amount, { maximumFractionDigits: 0 })

type RazorpayHandlerResponseSimple = {
  razorpay_order_id?: string
  razorpay_payment_id?: string
  razorpay_signature?: string
}

export default function AnnadanaSevaPage() {
  const razorpay = useRazorpay()
  const offeringRef = useRef<HTMLElement>(null)
  const [sevaId, setSevaId] = useState(SEVA_OPTIONS[0].id)
  const [amountInput, setAmountInput] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [blessings, setBlessings] = useState<{
    receiptNumber: string
    amount: number
    donorInfo: DonorInfo
  } | null>(null)

  const sevaLabel = SEVA_OPTIONS.find((o) => o.id === sevaId)?.label ?? SEVA_NAME
  const donateAmount = Math.round(Number(amountInput)) || 0

  useEffect(() => {
    trackLandingPageView(SEVA_NAME)
  }, [])

  const selectSeva = (id: string) => {
    setSevaId(id)
    const option = SEVA_OPTIONS.find((o) => o.id === id)
    if (option?.amount) setAmountInput(String(option.amount))
  }

  // Thali cards pick that pack in the donation form below
  const chooseThali = (id: string) => {
    selectSeva(id)
    offeringRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const scrollToOffering = () => offeringRef.current?.scrollIntoView({ behavior: 'smooth' })

  const handleOpenDonateModal = () => {
    setModalOpen(true)
    trackInitiateCheckout(donateAmount, SEVA_NAME, 'annadana')
  }

  const handleModalSubmit = async (values: DonateModalFormValues) => {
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

      const order = await createOrder({
        campaignId: CAMPAIGN_ID,
        amount,
        donorEmail,
        donorName,
        donorPhone: values.phone.trim(),
        donorPAN: panNormalized,
        donorAddress,
        // Thali breakdown is stored on the donation so the kitchen knows what was sponsored
        dedication: `Annadana: ${sevaLabel}`,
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

                  trackPurchase(amount, SEVA_NAME, donation.receiptNumber, 'annadana')

                  setModalOpen(false)
                  setAmountInput('')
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
  }

  return (
    <>
      <Helmet>
        <title>Annadana Seva · ISKCON Mangalore</title>
        <meta
          name="description"
          content="Sponsor Annadana at ISKCON Mangalore — offer prasadam meals to devotees and pilgrims at ₹55 per plate. 80G tax benefit available."
        />
      </Helmet>

      {/* Hero */}
      <section className="relative overflow-hidden bg-maroon text-white">
        <img src={heroImg} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-maroon via-maroon/85 to-peacock-950/40" />
        <Container size="xl" className="relative z-[1] py-20 sm:py-28">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="max-w-xl"
          >
            <h1 className="font-heading text-5xl font-bold text-gold-200 sm:text-6xl">Annadana Seva</h1>
            <p className="mt-4 text-lg text-white/90 sm:text-xl">
              Help us serve sanctified prasadam to devotees and pilgrims. Let no one who comes to the Lord&apos;s
              temple go hungry.
            </p>
            <p className="mt-4 font-semibold text-gold-300">Sponsor a meal for just ₹{PRICE_PER_PLATE} per plate</p>
            <Button
              variant="secondary"
              size="xl"
              onClick={scrollToOffering}
              className="mt-8 bg-gradient-to-r from-gold-400 via-saffron to-gold-400 font-bold text-maroon hover:from-gold-400/90 hover:to-gold-400/90"
            >
              <Gift className="mr-2 h-6 w-6" />
              Donate Now
            </Button>
          </motion.div>
        </Container>
      </section>

      {/* Intro */}
      <section className="bg-cream py-16">
        <Container size="lg">
          <SectionHeading alignment="center" title="Annadana Donation Online" decorative />
          <motion.blockquote
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="mt-10 rounded-2xl border-l-4 border-maroon bg-white p-6 shadow-lg sm:p-8"
          >
            <p className="font-heading text-lg italic leading-relaxed text-maroon sm:text-xl">
              &ldquo;Your Annadana donation helps serve prasadam to devotees and pilgrims visiting Sri Sri Krishna
              Balaram Mandir. Every plate you sponsor is first offered to the Lord and then lovingly served.&rdquo;
            </p>
            <p className="mt-4 text-peacock-900/80">Donate now and receive the Lord&apos;s blessings along with tax benefits.</p>
          </motion.blockquote>
        </Container>
      </section>

      {/* How it helps */}
      <section className="bg-white py-16">
        <Container size="xl">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <motion.img
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              src="/gallery/prasadam-distribution.jpg"
              alt="Prasadam distribution at ISKCON Mangalore"
              className="w-full rounded-3xl object-cover shadow-xl"
            />
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
            >
              <h2 className="font-heading text-3xl font-bold text-maroon sm:text-4xl">How Your Donation Helps</h2>
              <p className="mt-4 leading-relaxed text-peacock-900/85">
                Every day, ISKCON Mangalore serves prasadam to devotees, pilgrims and visitors at the temple. Your
                contribution helps buy ingredients, cook the offerings for Sri Sri Krishna Balaram, and serve the meals
                with care.
              </p>
              <p className="mt-4 leading-relaxed text-peacock-900/85">
                Annadana is glorified in the scriptures as the greatest charity — feeding the hungry is service to the
                Lord Himself.
              </p>
              <Button
                variant="secondary"
                size="lg"
                onClick={scrollToOffering}
                className="mt-6 bg-gradient-to-r from-gold-400 via-saffron to-gold-400 font-bold text-maroon"
              >
                Donate Now
              </Button>
            </motion.div>
          </div>
        </Container>
      </section>

      {/* Thali packs */}
      <section className="bg-cream py-16">
        <Container size="xl">
          <SectionHeading
            alignment="center"
            title={`Sponsor Meals at ₹${PRICE_PER_PLATE} per Plate`}
            subtitle="Choose a thali pack, or offer any amount below"
            decorative
          />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {THALI_OPTIONS.map((option) => (
              <div
                key={option.id}
                className={cn(
                  'flex flex-col rounded-2xl border-2 bg-white p-5 shadow-lg transition',
                  sevaId === option.id ? 'border-gold-400' : 'border-maroon/15',
                )}
              >
                <UtensilsCrossed className="h-8 w-8 text-saffron" aria-hidden />
                <h3 className="mt-3 font-heading text-2xl font-bold text-maroon">{option.label}</h3>
                <p className="text-lg font-semibold text-peacock-900/80">{formatRupees(option.amount)}</p>
                <button
                  type="button"
                  onClick={() => chooseThali(option.id)}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-maroon py-2 font-semibold text-gold-100 transition hover:bg-maroon/90"
                >
                  Add <Plus className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* Donation form: seva + amount only; donor details are collected in the popup */}
      <section ref={offeringRef} className="scroll-mt-24 bg-gradient-to-br from-maroon via-peacock-950 to-maroon py-16 text-white">
        <Container size="xl">
          <SectionHeading
            alignment="center"
            title="Donate for Annadana"
            decorative
            className="text-cream [&_h2]:text-cream [&_p]:text-gold-100/85"
          />

          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <div className="rounded-3xl border-2 border-gold-400/35 bg-white/5 p-6 sm:p-8">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-sm text-gold-100/85">Select Seva</span>
                  <select
                    value={sevaId}
                    onChange={(e) => selectSeva(e.target.value)}
                    className="mt-2 w-full rounded-xl border-2 border-transparent bg-white px-4 py-3 text-peacock-900 outline-none focus:border-gold-400"
                  >
                    {SEVA_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-sm text-gold-100/85">Amount</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="₹ Enter Amount"
                    className="mt-2 w-full rounded-xl border-2 border-transparent bg-white px-4 py-3 text-peacock-900 outline-none focus:border-gold-400"
                  />
                </label>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {PRESET_AMOUNTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountInput(String(preset))}
                    className={cn(
                      'rounded-xl border-2 py-2 text-sm font-semibold transition',
                      amountInput === String(preset)
                        ? 'border-gold-400 bg-gold-400 text-maroon'
                        : 'border-white/30 text-cream hover:border-gold-400',
                    )}
                  >
                    {preset.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>

              <div className="mt-8 text-center">
                <Button
                  variant="secondary"
                  size="xl"
                  onClick={handleOpenDonateModal}
                  disabled={donateAmount < 1}
                  className="w-full bg-gradient-to-r from-gold-400 via-saffron to-gold-400 font-bold text-maroon hover:from-gold-400/90 hover:to-gold-400/90 sm:w-auto"
                >
                  <Gift className="mr-2 h-6 w-6" />
                  Donate {donateAmount > 0 ? formatRupees(donateAmount) : ''}
                </Button>
              </div>
            </div>

            <div className="flex flex-col justify-center gap-4 rounded-3xl border-2 border-gold-400/35 bg-white/5 p-6 text-sm leading-relaxed text-white/85 sm:p-8">
              <p>*80G tax benefit available as per the Income Tax Act, 1961. Add your PAN in the donation form to receive an 80G receipt.</p>
              <p>
                *By proceeding, you are agreeing to our{' '}
                <Link to="/terms-and-conditions" className="text-gold-200 underline">
                  Terms &amp; Conditions
                </Link>{' '}
                &amp;{' '}
                <Link to="/privacy-policy" className="text-gold-200 underline">
                  Privacy Policy
                </Link>
              </p>
              <div>
                <h3 className="font-heading text-xl font-bold text-gold-200">Support</h3>
                <p className="mt-2">For more information please contact:</p>
                <p className="mt-1">
                  <a href="tel:+919686107444" className="text-gold-200 hover:underline">+91 96861 07444</a>
                  {' · '}
                  <a href="mailto:contact@iskconmangalore.org" className="text-gold-200 hover:underline">contact@iskconmangalore.org</a>
                </p>
              </div>
              <p className="text-white/70">Secure payment via Razorpay · UPI, cards and net banking accepted</p>
            </div>
          </div>
        </Container>
      </section>

      {/* Donor benefits */}
      <section className="bg-cream py-16">
        <Container size="xl">
          <div className="grid gap-6 md:grid-cols-3">
            {[
              { icon: '🙏', title: 'Offered to the Lord', description: 'Every meal is first offered to Sri Sri Krishna Balaram before it is served' },
              { icon: '📜', title: '80G Tax Benefit', description: 'Add your PAN in the donation form to receive an 80G tax receipt' },
              { icon: '📱', title: 'Instant Receipt', description: 'Your donation receipt is sent to your WhatsApp right after payment' },
            ].map((item, index) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1, duration: 0.5 }}
                className="rounded-2xl border border-maroon/20 bg-white p-6 text-center shadow-lg"
              >
                <div className="text-4xl">{item.icon}</div>
                <h3 className="mt-4 font-heading text-xl font-bold text-maroon">{item.title}</h3>
                <p className="mt-2 text-peacock-900/80">{item.description}</p>
              </motion.div>
            ))}
          </div>
        </Container>
      </section>

      {/* Scriptures */}
      <section className="bg-white py-16">
        <Container size="lg">
          <SectionHeading alignment="center" title="Glories of Annadana" subtitle="From the scriptures" decorative />
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {SLOKAS.map((sloka) => (
              <div key={sloka.text} className="rounded-2xl border-l-4 border-saffron bg-saffron/5 p-6">
                <p className="whitespace-pre-line font-sanskrit text-lg text-maroon">{sloka.text}</p>
                <p className="mt-3 text-peacock-900/80">{sloka.translation}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* FAQ */}
      <section className="bg-cream py-16">
        <Container size="md">
          <SectionHeading alignment="center" title="Frequently Asked Questions" decorative />
          <div className="mt-10 space-y-3">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group rounded-2xl border border-maroon/15 bg-white p-5 shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-heading text-lg font-semibold text-maroon">
                  {faq.q}
                  <ChevronDown className="h-5 w-5 shrink-0 transition group-open:rotate-180" aria-hidden />
                </summary>
                <p className="mt-3 leading-relaxed text-peacock-900/80">{faq.a}</p>
              </details>
            ))}
          </div>
        </Container>
      </section>

      <DonateModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        amount={donateAmount}
        sevaName={SEVA_NAME}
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
