import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Gift, Heart, Sparkles, Calendar, CheckCircle, Lamp, Users, Flame, Star, Shield, Clock } from 'lucide-react'
import { Helmet } from 'react-helmet-async'
import { useNavigate } from 'react-router-dom'
import DonateModal from '@/components/donations/DonateModal'
import type { DonateModalFormValues } from '@/components/donations/DonateModal'
import BlessingsSuccessScreen from '@/components/donations/BlessingsSuccessScreen'
import type { DonorInfo } from '@/components/donations/BlessingsSuccessScreen'
import Button from '@/components/ui/Button'
import Container from '@/components/ui/Container'
import SectionHeading from '@/components/ui/SectionHeading'
import { useRazorpay } from '@/hooks/useRazorpay'
import { createOrder, verifyPayment } from '@/services/donationService'
import { ApiHttpError } from '@/services/api'
import { trackLandingPageView, trackInitiateCheckout, trackPurchase, trackPaymentFailed } from '@/utils/metaPixel'
import { cn } from '@/utils/cn'

// Campaign ID placeholder
const CAMPAIGN_ID = 1

type RazorpayHandlerResponseSimple = {
  razorpay_order_id?: string
  razorpay_payment_id?: string
  razorpay_signature?: string
}

interface SevaOption {
  id: string
  name: string
  description: string
  price: number
  popular?: boolean
  featured?: boolean
  icon: React.ReactNode
  features: string[]
  highlight?: string
}

const SEVA_OPTIONS: SevaOption[] = [
  {
    id: 'deep-daan',
    name: 'Deep Daan Seva',
    description: 'Offer a ghee lamp to Lord Damodar during the sacred Kartik month',
    price: 251,
    popular: true,
    icon: <Lamp className="h-6 w-6" />,
    features: ['Individual lamp offering', 'Priestly offering on your behalf', 'Blessings for prosperity', 'Prasad distribution'],
    highlight: 'Most popular choice'
  },
  {
    id: 'deep-daan-week',
    name: 'Deep Daan - Week',
    description: 'Daily lamp offering for one week during Kartik month',
    price: 1751,
    icon: <Calendar className="h-6 w-6" />,
    features: ['7 days of lamp offering', 'Continuous worship', 'Family blessings', 'Special recognition']
  },
  {
    id: 'deep-daan-month',
    name: 'Deep Daan - Month',
    description: 'Daily lamp offering for entire Kartik month (30 days)',
    price: 7501,
    popular: true,
    featured: true,
    icon: <Flame className="h-6 w-6" />,
    features: ['30 days of lamp offering', 'Most meritorious', 'Yajaman status', 'Eternal spiritual benefits'],
    highlight: 'Best spiritual value'
  },
  {
    id: 'annadan-seva',
    name: 'Annadan Seva',
    description: 'Sponsor prasadam distribution to devotees during Kartik',
    price: 1001,
    icon: <Users className="h-6 w-6" />,
    features: ['Feed 50 devotees', 'Kartik special prasadam', 'Sattvic meals', 'Spiritual merit']
  },
  {
    id: 'monthly-subscription',
    name: 'Monthly Subscription',
    description: 'Recurring monthly support for temple maintenance',
    price: 500,
    icon: <Heart className="h-6 w-6" />,
    features: ['Automatic monthly giving', 'Uninterrupted seva', 'Tax benefits', 'Exclusive updates'],
    highlight: 'Convenient giving'
  },
  {
    id: 'premium-seva',
    name: 'Premium Seva Package',
    description: 'Complete Kartik seva with all offerings and special pujas',
    price: 15001,
    popular: true,
    icon: <Sparkles className="h-6 w-6" />,
    features: ['All sevas included', 'Special abhisheka', 'Archana participation', 'VIP recognition'],
    highlight: 'Complete experience'
  }
]

const CUSTOM_AMOUNTS = [501, 1001, 2501, 5001, 10001, 25001]

export default function KarthikDeepostavaPage() {
  const razorpay = useRazorpay()
  const [modalOpen, setModalOpen] = useState(false)
  const [selectedSeva, setSelectedSeva] = useState<SevaOption | null>(null)
  const [customAmount, setCustomAmount] = useState<number>(0)
  const navigate = useNavigate()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [blessings, setBlessings] = useState<{
    receiptNumber: string
    amount: number
    donorInfo: DonorInfo
  } | null>(null)

  // Track landing page view on mount
  useEffect(() => {
    trackLandingPageView('Karthik Deepostava Seva')
  }, [])

  const handleSevaSelect = useCallback((seva: SevaOption) => {
    setSelectedSeva(seva)
    setCustomAmount(seva.price)
    setModalOpen(true)
    trackInitiateCheckout(seva.price, seva.name, 'karthik-seva')
  }, [])

  const handleCustomAmount = useCallback((amount: number) => {
    setCustomAmount(amount)
    setSelectedSeva(null)
    setModalOpen(true)
    trackInitiateCheckout(amount, 'Custom Donation', 'karthik-seva')
  }, [])

  const handleModalSubmit = useCallback(
    async (values: DonateModalFormValues) => {
      setIsSubmitting(true)
      try {
        await razorpay.reload()

        const amount = Math.round(customAmount)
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
        })

        await new Promise<void>((resolvePromise, rejectPromise) => {
          void razorpay
            .openPayment(order, {
              donorName,
              donorEmail,
              donorPhone: values.phone.trim(),
              description: selectedSeva?.name || 'Karthik Deepostava Seva',
              imageUrl: 'https://iskconmangalore.org/assets/karthik-deepostava-banner.jpg',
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

                    const sevaName = selectedSeva?.name || 'Karthik Deepostava Seva'
                    trackPurchase(amount, sevaName, donation.receiptNumber, 'karthik-seva')

                    setModalOpen(false)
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
                    const sevaName = selectedSeva?.name || 'Karthik Deepostava Seva'
                    trackPaymentFailed(amount, sevaName, error instanceof Error ? error.message : 'Unknown error')
                    rejectPromise(error instanceof Error ? error : new Error('verify failed'))
                  }
                })()
              },
              onFailure(reason: unknown) {
                const sevaName = selectedSeva?.name || 'Karthik Deepostava Seva'
                trackPaymentFailed(amount, sevaName, reason instanceof Error ? reason.message : 'Payment dismissed')
                rejectPromise(reason instanceof Error ? reason : new Error('payment dismissed'))
              },
            })
            .catch((error: unknown) => {
              const sevaName = selectedSeva?.name || 'Karthik Deepostava Seva'
              trackPaymentFailed(amount, sevaName, error instanceof Error ? error.message : 'Checkout bootstrap failed')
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
        const sevaName = selectedSeva?.name || 'Karthik Deepostava Seva'
        trackPaymentFailed(customAmount, sevaName, message)
        alert(message)
      } finally {
        setIsSubmitting(false)
      }
    },
    [customAmount, razorpay, selectedSeva],
  )

  return (
    <>
      <Helmet>
        <title>Karthik Deepostava Seva · ISKCON Mangalore</title>
        <meta
          name="description"
          content="Participate in the sacred Kartik Deepostava Seva at ISKCON Mangalore. Offer lamps, sponsor prasadam, and receive eternal blessings during the most auspicious Kartik month."
        />
        <meta name="keywords" content="Karthik Deepostava, Damodar, ISKCON Mangalore, Deep Daan, Seva, Donation" />
      </Helmet>

      {/* Hero Section */}
      <section className="relative bg-gradient-to-br from-maroon via-peacock-900 to-maroon py-20 text-white overflow-hidden">
        <div className="absolute inset-0 bg-[url('https://iskconmangalore.org/assets/krishna_balaram.JPG')] bg-cover bg-center opacity-10" />
        <div className="absolute inset-0 bg-gradient-to-r from-maroon/95 via-peacock-900/90 to-maroon/95" />
        
        <Container size="lg" className="relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center"
          >
            <div className="mb-6 flex justify-center">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.2, type: "spring" }}
                className="rounded-full bg-gold-400/20 p-6 backdrop-blur-sm border-2 border-gold-400/30"
              >
                <Flame className="h-16 w-16 text-gold-400" />
              </motion.div>
            </div>
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="font-heading text-4xl md:text-6xl font-bold text-gold-200 mb-4"
            >
              Kartik Deepostava Seva
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="text-xl md:text-2xl text-white/90 mb-6 font-semibold"
            >
              Offer Your Heart to Lord Damodar
            </motion.p>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="text-lg text-white/80 max-w-3xl mx-auto mb-8 leading-relaxed"
            >
              During the sacred month of Kartik, even a simple lamp offering to Lord Krishna brings more spiritual merit than thousands of years of pious activities. Join us in this most auspicious seva and receive unlimited blessings.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.6, duration: 0.5 }}
              className="flex flex-col sm:flex-row gap-4 justify-center"
            >
              <Button
                variant="secondary"
                size="xl"
                onClick={() => handleSevaSelect(SEVA_OPTIONS[0])}
                className="bg-gradient-to-r from-gold-400 via-saffron to-gold-400 hover:from-gold-400/90 hover:to-gold-400/90 text-maroon font-bold shadow-lg"
              >
                <Gift className="mr-2 h-6 w-6" />
                Start Your Seva
              </Button>
              <Button
                variant="outline"
                size="xl"
                onClick={() => handleSevaSelect(SEVA_OPTIONS[2])}
                className="border-2 border-gold-400 text-gold-200 hover:bg-gold-400/10 font-semibold"
              >
                <Star className="mr-2 h-6 w-6" />
                Best Value - Full Month
              </Button>
            </motion.div>
          </motion.div>
        </Container>
      </section>

      {/* Countdown Timer */}
      <section className="bg-gold-400 py-6">
        <Container size="lg">
          <div className="text-center">
            <p className="text-maroon font-semibold mb-2">Kartik Month Begins In</p>
            <div className="flex justify-center gap-4">
              {['Days', 'Hours', 'Minutes', 'Seconds'].map((unit) => (
                <div key={unit} className="bg-maroon text-white px-4 py-2 rounded-lg min-w-[80px]">
                  <div className="text-2xl font-bold">00</div>
                  <div className="text-xs">{unit}</div>
                </div>
              ))}
            </div>
          </div>
        </Container>
      </section>

      {/* Significance Section */}
      <section className="bg-cream py-20">
        <Container size="lg">
          <SectionHeading
            alignment="center"
            title="Why Kartik Deepostava?"
            subtitle="The most sacred month for spiritual advancement"
            decorative
          />
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {[
              {
                icon: <Flame className="h-8 w-8" />,
                title: 'Most Auspicious Month',
                description: 'Kartik is the favorite month of Lord Krishna. Even a small seva performed during this time yields unlimited spiritual benefits that cannot be measured.'
              },
              {
                icon: <Lamp className="h-8 w-8" />,
                title: 'Deep Daan Seva',
                description: 'Offering ghee lamps to Lord Damodar during Kartik is said to grant liberation and eternal residence in Vrindavan, the spiritual abode of Lord Krishna.'
              },
              {
                icon: <Heart className="h-8 w-8" />,
                title: 'Unlimited Blessings',
                description: 'The scriptures declare that the merit received during Kartik cannot be measured - it is truly unlimited and brings protection to generations.'
              }
            ].map((item, index) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1, duration: 0.5 }}
                className="rounded-2xl border-2 border-maroon/20 bg-white p-8 text-center shadow-lg hover:shadow-xl transition-shadow"
              >
                <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-maroon to-maroon/80 text-white shadow-md">
                  {item.icon}
                </div>
                <h3 className="font-heading text-xl font-bold text-maroon mb-4">{item.title}</h3>
                <p className="text-peacock-900/80 leading-relaxed">{item.description}</p>
              </motion.div>
            ))}
          </div>
        </Container>
      </section>

      {/* Seva Options Section */}
      <section className="bg-white py-20">
        <Container size="lg">
          <SectionHeading
            alignment="center"
            title="Choose Your Seva"
            subtitle="Select from our specially curated Kartik seva options"
            decorative
          />
          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {SEVA_OPTIONS.map((seva, index) => (
              <motion.div
                key={seva.id}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1, duration: 0.5 }}
                className={cn(
                  "relative rounded-2xl border-2 p-6 transition-all hover:shadow-2xl hover:-translate-y-1",
                  seva.featured 
                    ? "border-gold-400 bg-gradient-to-br from-gold-50 via-white to-gold-50 shadow-xl" 
                    : seva.popular 
                    ? "border-maroon/30 bg-gradient-to-br from-maroon/5 to-white shadow-lg" 
                    : "border-maroon/20 bg-white shadow-md"
                )}
              >
                {seva.featured && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-gold-400 to-saffron px-4 py-2 text-sm font-bold text-maroon shadow-md">
                      <Star className="h-4 w-4 fill-current" />
                      Best Value
                    </span>
                  </div>
                )}
                {seva.popular && !seva.featured && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-maroon px-3 py-1 text-xs font-bold text-white">
                      <Heart className="h-3 w-3 fill-current" />
                      Popular
                    </span>
                  </div>
                )}
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-maroon/10 text-maroon">
                  {seva.icon}
                </div>
                <h3 className="font-heading text-xl font-bold text-maroon mb-2">{seva.name}</h3>
                <p className="text-sm text-peacock-900/80 mb-4 leading-relaxed">{seva.description}</p>
                {seva.highlight && (
                  <div className="mb-4 inline-flex items-center gap-1 rounded-full bg-gold-100 px-3 py-1 text-xs font-semibold text-maroon">
                    <Sparkles className="h-3 w-3" />
                    {seva.highlight}
                  </div>
                )}
                <div className="mb-6">
                  <p className="text-3xl font-bold text-maroon">₹{seva.price.toLocaleString('en-IN')}</p>
                </div>
                <ul className="mb-6 space-y-3">
                  {seva.features.map((feature, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm text-peacock-900/80">
                      <CheckCircle className="h-5 w-5 text-maroon mt-0.5 flex-shrink-0" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Button
                  variant={seva.featured ? "maroon" : seva.popular ? "outline" : "outline"}
                  size="lg"
                  onClick={() => handleSevaSelect(seva)}
                  className={cn(
                    "w-full",
                    seva.featured && "bg-gradient-to-r from-maroon to-maroon/80 hover:from-maroon/90 hover:to-maroon/90",
                    !seva.featured && "border-maroon/30 text-maroon hover:bg-maroon hover:text-white"
                  )}
                >
                  {seva.featured ? (
                    <>
                      <Gift className="mr-2 h-5 w-5" />
                      Select Premium Seva
                    </>
                  ) : (
                    'Select This Seva'
                  )}
                </Button>
              </motion.div>
            ))}
          </div>
        </Container>
      </section>

      {/* Custom Amount Section */}
      <section className="bg-gradient-to-br from-maroon/5 to-cream py-20">
        <Container size="lg">
          <div className="max-w-3xl mx-auto text-center">
            <SectionHeading
              alignment="center"
              title="Custom Donation"
              subtitle="Choose any amount you wish to offer"
              decorative
            />
            <div className="mt-8 grid gap-4 sm:grid-cols-3 md:grid-cols-6">
              {CUSTOM_AMOUNTS.map((amount) => (
                <Button
                  key={amount}
                  variant="outline"
                  size="lg"
                  onClick={() => handleCustomAmount(amount)}
                  className="border-maroon/30 text-maroon hover:bg-maroon hover:text-white transition-colors"
                >
                  ₹{amount.toLocaleString('en-IN')}
                </Button>
              ))}
            </div>
            <div className="mt-8 bg-white rounded-2xl p-6 shadow-lg max-w-md mx-auto">
              <label className="block text-sm font-semibold text-maroon mb-2 text-left">Enter Custom Amount</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  placeholder="Enter amount"
                  className="flex-1 px-4 py-3 rounded-lg border-2 border-maroon/30 focus:border-maroon focus:outline-none text-maroon font-semibold"
                  onChange={(e) => setCustomAmount(Number(e.target.value))}
                  min={1}
                />
                <Button
                  variant="maroon"
                  size="lg"
                  onClick={() => customAmount > 0 && handleCustomAmount(customAmount)}
                  disabled={customAmount <= 0}
                  className="whitespace-nowrap"
                >
                  Donate
                </Button>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* Benefits Section */}
      <section className="bg-white py-20">
        <Container size="lg">
          <SectionHeading
            alignment="center"
            title="Benefits of Kartik Seva"
            subtitle="Spiritual and material benefits as described in scriptures"
            decorative
          />
          <div className="mt-12 grid gap-8 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: <Shield className="h-6 w-6" />,
                title: 'Divine Protection',
                description: 'Receive Lord Krishna\'s special protection throughout the year'
              },
              {
                icon: <Star className="h-6 w-6" />,
                title: 'Spiritual Progress',
                description: 'Accelerate your spiritual journey exponentially'
              },
              {
                icon: <Heart className="h-6 w-6" />,
                title: 'Family Blessings',
                description: 'Bring prosperity and peace to your entire family'
              },
              {
                icon: <Clock className="h-6 w-6" />,
                title: 'Eternal Merit',
                description: 'Benefits that continue lifetime after lifetime'
              }
            ].map((item, index) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1, duration: 0.5 }}
                className="text-center"
              >
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-maroon/10 text-maroon">
                  {item.icon}
                </div>
                <h3 className="font-heading text-lg font-bold text-maroon mb-2">{item.title}</h3>
                <p className="text-sm text-peacock-900/80">{item.description}</p>
              </motion.div>
            ))}
          </div>
        </Container>
      </section>

      {/* Trust Section */}
      <section className="bg-gradient-to-br from-maroon via-peacock-950 to-maroon py-20 text-white">
        <Container size="lg">
          <SectionHeading
            alignment="center"
            title="Your Seva Matters"
            subtitle="Transparent, accountable, and spiritually fulfilling"
            decorative
            className="text-cream [&_h2]:text-cream [&_p]:text-gold-100/85"
          />
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {[
              {
                icon: '🔍',
                title: 'Transparent Accounting',
                description: 'Every rupee is accounted for and reaches the altar. Devotional accountants publish detailed reports and conduct open-house reviews.'
              },
              {
                icon: '📜',
                title: 'Tax Benefits',
                description: 'All donations are eligible for 80G tax exemption. Receive instant tax receipts for your seva with proper documentation.'
              },
              {
                icon: '✨',
                title: 'Spiritual Merit',
                description: 'Your seva during Kartik brings unlimited spiritual blessings and divine protection for your family according to Vedic scriptures.'
              }
            ].map((item, index) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1, duration: 0.5 }}
                className="rounded-2xl border border-gold-400/30 bg-white/10 p-8 text-center backdrop-blur-sm hover:bg-white/15 transition-colors"
              >
                <div className="text-5xl mb-4">{item.icon}</div>
                <h3 className="font-heading text-xl font-bold text-gold-200 mb-3">{item.title}</h3>
                <p className="text-white/90 leading-relaxed">{item.description}</p>
              </motion.div>
            ))}
          </div>
        </Container>
      </section>

      {/* CTA Section */}
      <section className="bg-gold-400 py-16">
        <Container size="lg">
          <div className="text-center">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-maroon mb-4">
              Don't Miss This Auspicious Opportunity
            </h2>
            <p className="text-lg text-maroon/80 mb-8 max-w-2xl mx-auto">
              Kartik month comes only once a year. Make your offering today and receive blessings that last lifetimes.
            </p>
            <Button
              variant="maroon"
              size="xl"
              onClick={() => handleSevaSelect(SEVA_OPTIONS[2])}
              className="bg-gradient-to-r from-maroon to-maroon/80 hover:from-maroon/90 hover:to-maroon/90 shadow-xl"
            >
              <Gift className="mr-2 h-6 w-6" />
              Offer Full Month Deep Daan
            </Button>
          </div>
        </Container>
      </section>

      {/* Donate Modal */}
      <DonateModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        amount={customAmount}
        sevaName={selectedSeva?.name || 'Karthik Deepostava Seva'}
        sevaType="Karthik Deepostava Campaign"
        onSubmit={handleModalSubmit}
        isSubmitting={isSubmitting}
      />

      {/* Blessings Success Screen */}
      {blessings && (
        <BlessingsSuccessScreen
          amount={blessings.amount}
          receiptNumber={blessings.receiptNumber}
          campaignTitle="Karthik Deepostava Seva"
          donorInfo={blessings.donorInfo}
          onClose={() => setBlessings(null)}
        />
      )}
    </>
  )
}