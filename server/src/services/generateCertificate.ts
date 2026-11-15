import { jsPDF } from 'jspdf'
import { LOGO_BASE64 } from './assets/logo.base64'

export interface CertificateData {
  devoteeName: string
  totalRounds: number
  certificateDate: string
  eventName: string
}

export async function generateHarinamCertificate(data: CertificateData): Promise<Uint8Array> {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 20
  const contentWidth = pageWidth - margin * 2
  const centerX = pageWidth / 2
  const centerY = pageHeight / 2

  // Colors
  const darkBrown: [number, number, number] = [101, 67, 33]
  const black: [number, number, number] = [0, 0, 0]
  const gray: [number, number, number] = [80, 80, 80]
  const gold: [number, number, number] = [178, 134, 46]
  const maroon: [number, number, number] = [128, 0, 0]
  const saffron: [number, number, number] = [255, 127, 0]

  let y = 15

  // --- Decorative Border ---
  pdf.setDrawColor(...gold)
  pdf.setLineWidth(2)
  pdf.rect(10, 10, pageWidth - 20, pageHeight - 20)
  pdf.setLineWidth(1)
  pdf.rect(12, 12, pageWidth - 24, pageHeight - 24)

  // --- Logo ---
  const logoWidth = 35
  const logoHeight = 18

  pdf.addImage(
    LOGO_BASE64,
    "PNG",
    centerX - logoWidth / 2,
    y,
    logoWidth,
    logoHeight
  )

  y += logoHeight + 10

  // --- Header ---
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(14)
  pdf.setTextColor(...maroon)
  pdf.text('INTERNATIONAL SOCIETY FOR KRISHNA CONSCIOUSNESS', centerX, y, { align: 'center' })
  y += 6

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  pdf.setTextColor(...gray)
  pdf.text('ISKCON Mangalore', centerX, y, { align: 'center' })
  y += 15

  // --- Certificate Title ---
  pdf.setFont('times', 'bold')
  pdf.setFontSize(28)
  pdf.setTextColor(...maroon)
  pdf.text('CERTIFICATE OF', centerX, y, { align: 'center' })
  y += 10

  pdf.setFont('times', 'bold')
  pdf.setFontSize(32)
  pdf.setTextColor(...saffron)
  pdf.text('APPRECIATION', centerX, y, { align: 'center' })
  y += 12

  pdf.setFont('times', 'italic')
  pdf.setFontSize(16)
  pdf.setTextColor(...darkBrown)
  pdf.text('Harinam Japa Participation', centerX, y, { align: 'center' })
  y += 15

  // --- Decorative Line ---
  pdf.setDrawColor(...gold)
  pdf.setLineWidth(1)
  pdf.line(centerX - 50, y, centerX + 50, y)
  y += 15

  // --- Presented to ---
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(12)
  pdf.setTextColor(...gray)
  pdf.text('This certificate is proudly presented to', centerX, y, { align: 'center' })
  y += 10

  // --- Name ---
  pdf.setFont('times', 'bold')
  pdf.setFontSize(24)
  pdf.setTextColor(...maroon)
  pdf.text(data.devoteeName, centerX, y, { align: 'center' })
  y += 12

  // --- Achievement Text ---
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(12)
  pdf.setTextColor(...black)
  pdf.text('for their dedicated participation in', centerX, y, { align: 'center' })
  y += 8

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(14)
  pdf.setTextColor(...maroon)
  pdf.text(data.eventName, centerX, y, { align: 'center' })
  y += 10

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(12)
  pdf.setTextColor(...black)
  pdf.text('having chanted a total of', centerX, y, { align: 'center' })
  y += 8

  // --- Total Rounds Highlight ---
  pdf.setFillColor(252, 248, 240)
  pdf.setDrawColor(...gold)
  pdf.setLineWidth(1)
  const roundsBoxWidth = 80
  const roundsBoxHeight = 25
  pdf.roundedRect(centerX - roundsBoxWidth / 2, y, roundsBoxWidth, roundsBoxHeight, 3, 3, 'FD')
  
  pdf.setFont('times', 'bold')
  pdf.setFontSize(20)
  pdf.setTextColor(...maroon)
  pdf.text(`${data.totalRounds} Rounds`, centerX, y + 16, { align: 'center' })
  y += roundsBoxHeight + 12

  // --- Appreciation Message ---
  pdf.setFont('helvetica', 'italic')
  pdf.setFontSize(11)
  pdf.setTextColor(...darkBrown)
  const message = 'May your sincere chanting bring you closer to Lord Krishna and fill your life with divine happiness and spiritual prosperity.'
  const messageLines = pdf.splitTextToSize(message, contentWidth - 40)
  pdf.text(messageLines, centerX, y, { align: 'center' })
  y += messageLines.length * 5 + 15

  // --- Date ---
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10)
  pdf.setTextColor(...gray)
  pdf.text(`Date: ${data.certificateDate}`, centerX, y, { align: 'center' })
  y += 20

  // --- Signature Section ---
  const signatureY = pageHeight - 35

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10)
  pdf.setTextColor(...darkBrown)
  pdf.text('Temple President', margin + 30, signatureY, { align: 'center' })
  pdf.line(margin + 10, signatureY - 5, margin + 50, signatureY - 5)

  pdf.text('ISKCON Mangalore', pageWidth - margin - 30, signatureY, { align: 'center' })
  pdf.line(pageWidth - margin - 50, signatureY - 5, pageWidth - margin - 10, signatureY - 5)

  // --- Footer ---
  pdf.setFont('helvetica', 'italic')
  pdf.setFontSize(9)
  pdf.setTextColor(...maroon)
  pdf.text('Hare Krishna Hare Krishna Krishna Krishna Hare Hare', centerX, pageHeight - 15, { align: 'center' })
  pdf.text('Hare Rama Hare Rama Rama Rama Hare Hare', centerX, pageHeight - 10, { align: 'center' })

  const buffer = pdf.output("arraybuffer")
  return new Uint8Array(buffer)
}

export function numberToWords(num: number): string {
  if (num === 0) return 'Zero'

  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

  function convertLessThanHundred(n: number): string {
    if (n === 0) return ''
    if (n < 20) return ones[n]
    const ten = Math.floor(n / 10)
    const unit = n % 10
    return tens[ten] + (unit ? ' ' + ones[unit] : '')
  }

  function convertLessThanThousand(n: number): string {
    if (n === 0) return ''
    if (n < 100) return convertLessThanHundred(n)
    const hundred = Math.floor(n / 100)
    const remainder = n % 100
    return ones[hundred] + ' Hundred' + (remainder ? ' and ' + convertLessThanHundred(remainder) : '')
  }

  function convert(n: number): string {
    if (n === 0) return ''
    
    let result = ''
    const lastThree = n % 1000
    n = Math.floor(n / 1000)
    
    if (lastThree > 0) {
      result = convertLessThanThousand(lastThree)
    }
    
    const scales = ['', 'Thousand', 'Lakh', 'Crore']
    let scaleIndex = 1
    
    while (n > 0) {
      const chunk = n % 100
      n = Math.floor(n / 100)
      
      if (chunk > 0) {
        const chunkStr = convertLessThanHundred(chunk)
        if (chunkStr) {
          result = chunkStr + ' ' + scales[scaleIndex] + (result ? ' ' + result : '')
        }
      }
      
      scaleIndex++
    }
    
    return result.trim()
  }

  return convert(num)
}
