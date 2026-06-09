/**
 * Sprint VS-160 — K10 PDF-utkast.
 *
 * Genererar en PDF som UNDERLAG (ej officiell SKV-blankett) för K10-bilagan
 * till INK2 — fåmansbolags-deklaration. Innehåller:
 *
 *   1. Företags-info (namn, org-nr, FY-period)
 *   2. UTKAST-varning ("verifiera mot SKV-blankett före inlämning")
 *   3. Ägartabell: namn, person-nr, andel (%), anskaffningskostnad (kr)
 *   4. Förenklingsregeln 3:12 — 2.75 × IBB per andel
 *   5. Promille-summa-check (varning om ≠ 1000)
 *
 * Ej inkluderat (backlog):
 *   - Sparat utdelningsutrymme (kräver historisk K10-data)
 *   - Faktisk utdelning från företaget (kräver utdelnings-input)
 *   - Officiell SKV-XML/PDF-fillable-inlämning
 *
 * Inkomstbasbelopp (IBB) hardcodas årligen — samma mönster som
 * `payroll-rates.ts` (M131/VS-155).
 */

import PDFDocument from 'pdfkit'
import type Database from 'better-sqlite3'
import { getCompany } from '../company-service'
import { listShareholders } from '../shareholder-service'
import { formatOreToKr } from '../../../shared/format-currency'
import { todayLocalFromNow } from '../../utils/now'
import type { Company, Shareholder } from '../../../shared/types'

function formatPromilleAsPercent(promille: number): string {
  const sign = promille < 0 ? '-' : ''
  const abs = Math.abs(promille)
  const whole = Math.trunc(abs / 10)
  const frac = abs % 10
  return `${sign}${whole}.${frac}`
}

const PAGE_WIDTH = 595.28
const MARGIN = 50
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN
const FONT_NORMAL = 'Helvetica'
const FONT_BOLD = 'Helvetica-Bold'
const FONT_OBLIQUE = 'Helvetica-Oblique'

/**
 * Inkomstbasbelopp (IBB) per kalenderår. Bumpas vid årsskiftet via PR.
 * Källa: SCB / Skatteverket. 2026: 80 600 kr (preliminärt — verifiera).
 */
const IBB_BY_YEAR: Record<number, number> = {
  2024: 76200,
  2025: 80600,
  2026: 80600, // verifiera vid bump
}

/** Förenklingsregeln-multiplikator (3:12-reglerna). */
const SIMPLIFIED_MULTIPLIER = 2.75

export function getIbbForYear(year: number): number {
  // Använd närmsta år som finns i tabellen (fallback till senaste kända).
  if (IBB_BY_YEAR[year]) return IBB_BY_YEAR[year]
  const knownYears = Object.keys(IBB_BY_YEAR)
    .map(Number)
    .sort((a, b) => b - a)
  return IBB_BY_YEAR[knownYears[0]] ?? 80600
}

/**
 * Beräknar förenklingsregeln-gränsbelopp i ören för en ägare baserat på
 * andel (promille). 2.75 × IBB × (promille / 1000).
 *
 * Heltalsaritmetik per M131: IBB är heltal-kronor → multiplicera först,
 * dela sist. Avrundning till heltal-ören.
 */
export function computeSimplifiedThresholdOre(
  sharePromille: number,
  year: number,
): number {
  const ibbKr = getIbbForYear(year)
  // 2.75 IBB × promille/1000, sedan kr→ore
  const thresholdKr = (SIMPLIFIED_MULTIPLIER * ibbKr * sharePromille) / 1000
  return Math.round(thresholdKr * 100)
}

interface K10DraftData {
  company: Company
  shareholders: Shareholder[]
  /** Kalenderår som K10 avser. */
  year: number
}

export async function generateK10DraftPdf(
  db: Database.Database,
  options: { companyId: number; year: number },
): Promise<Buffer> {
  const company = getCompany(db)
  if (!company) {
    throw {
      code: 'VALIDATION_ERROR',
      error: 'Inget företag konfigurerat — kan inte generera K10-utkast',
    }
  }

  const shareholdersResult = listShareholders(db, options.companyId)
  if (!shareholdersResult.success) {
    throw {
      code: shareholdersResult.code,
      error: shareholdersResult.error,
    }
  }
  if (shareholdersResult.data.length === 0) {
    throw {
      code: 'VALIDATION_ERROR',
      error:
        'Inga aktieägare registrerade — lägg till minst en innan K10-utkast',
    }
  }

  return renderPdf({
    company,
    shareholders: shareholdersResult.data,
    year: options.year,
  })
}

function renderPdf(data: K10DraftData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN })
    const chunks: Buffer[] = []
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    let y = MARGIN
    y = renderHeader(doc, data.company, data.year, y)
    y = renderDraftWarning(doc, y)
    y = renderShareholderTable(doc, data.shareholders, y)
    y = renderPromilleSumCheck(doc, data.shareholders, y)
    renderSimplifiedRule(doc, data.shareholders, data.year, y)
    renderFooter(doc, data.year)

    doc.end()
  })
}

function renderHeader(
  doc: PDFKit.PDFDocument,
  company: Company,
  year: number,
  startY: number,
): number {
  doc.font(FONT_BOLD).fontSize(18).text('K10 — UTKAST', MARGIN, startY)
  doc
    .font(FONT_NORMAL)
    .fontSize(11)
    .text(`Inkomstår ${year}`, MARGIN, startY + 22)

  doc.font(FONT_BOLD).fontSize(11)
  doc.text(company.name, MARGIN, startY, {
    width: CONTENT_WIDTH,
    align: 'right',
  })
  doc
    .font(FONT_NORMAL)
    .fontSize(9)
    .text(`Org.nr: ${company.org_number}`, MARGIN, startY + 16, {
      width: CONTENT_WIDTH,
      align: 'right',
    })

  return startY + 60
}

function renderDraftWarning(doc: PDFKit.PDFDocument, startY: number): number {
  const text =
    'UTKAST — detta är ett underlag för revisor. Verifiera mot officiell SKV-blankett K10 före inlämning. Sparat utdelningsutrymme och historisk utdelning är INTE inkluderat.'
  doc
    .font(FONT_OBLIQUE)
    .fontSize(9)
    .fillColor('#a05a00')
    .text(text, MARGIN, startY, {
      width: CONTENT_WIDTH,
      align: 'left',
    })
  doc.fillColor('#000')
  return startY + 50
}

function renderShareholderTable(
  doc: PDFKit.PDFDocument,
  shareholders: Shareholder[],
  startY: number,
): number {
  doc.font(FONT_BOLD).fontSize(12).text('Aktieägare', MARGIN, startY)

  let y = startY + 22
  // Header-rad
  doc.font(FONT_BOLD).fontSize(8)
  doc.text('Namn', MARGIN, y)
  doc.text('Person-nr', MARGIN + 180, y)
  doc.text('Andel', MARGIN + 290, y, { width: 50, align: 'right' })
  doc.text('Anskaffningskostnad', MARGIN + 350, y, {
    width: CONTENT_WIDTH - 350 + MARGIN,
    align: 'right',
  })
  y += 14
  doc
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + CONTENT_WIDTH, y)
    .stroke()
  y += 6

  doc.font(FONT_NORMAL).fontSize(9)
  for (const sh of shareholders) {
    doc.text(sh.name, MARGIN, y, { width: 175 })
    doc.text(sh.personal_number ?? '—', MARGIN + 180, y)
    doc.text(`${formatPromilleAsPercent(sh.share_promille)} %`, MARGIN + 290, y, {
      width: 50,
      align: 'right',
    })
    doc.text(formatOreToKr(sh.acquisition_cost_ore), MARGIN + 350, y, {
      width: CONTENT_WIDTH - 350 + MARGIN,
      align: 'right',
    })
    y += 18
  }

  return y + 10
}

function renderPromilleSumCheck(
  doc: PDFKit.PDFDocument,
  shareholders: Shareholder[],
  startY: number,
): number {
  const sumPromille = shareholders.reduce((s, sh) => s + sh.share_promille, 0)
  const isComplete = sumPromille === 1000
  const message = isComplete
    ? `Totalt ägande: 100,0 % (komplett)`
    : `Totalt ägande: ${formatPromilleAsPercent(sumPromille)} % — VARNING: ej fullt fördelat (förväntas 100,0 %)`

  doc.font(FONT_NORMAL).fontSize(9)
  doc.fillColor(isComplete ? '#000' : '#a02020')
  doc.text(message, MARGIN, startY)
  doc.fillColor('#000')

  return startY + 22
}

function renderSimplifiedRule(
  doc: PDFKit.PDFDocument,
  shareholders: Shareholder[],
  year: number,
  startY: number,
): number {
  const ibbKr = getIbbForYear(year)
  const totalThresholdKr = SIMPLIFIED_MULTIPLIER * ibbKr

  doc
    .font(FONT_BOLD)
    .fontSize(12)
    .text('Förenklingsregeln (3:12-reglerna)', MARGIN, startY)

  let y = startY + 22
  doc
    .font(FONT_NORMAL)
    .fontSize(9)
    .text(
      `IBB ${year}: ${ibbKr.toLocaleString('sv-SE')} kr · Total gränsbelopp 100% (2,75 × IBB): ${totalThresholdKr.toLocaleString('sv-SE')} kr`,
      MARGIN,
      y,
    )
  y += 18

  // Tabell: namn | andel | gränsbelopp i kr
  doc.font(FONT_BOLD).fontSize(8)
  doc.text('Ägare', MARGIN, y)
  doc.text('Andel', MARGIN + 200, y, { width: 60, align: 'right' })
  doc.text('Gränsbelopp (kr)', MARGIN + 280, y, {
    width: CONTENT_WIDTH - 280 + MARGIN,
    align: 'right',
  })
  y += 14
  doc
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + CONTENT_WIDTH, y)
    .stroke()
  y += 6

  doc.font(FONT_NORMAL).fontSize(9)
  for (const sh of shareholders) {
    const thresholdOre = computeSimplifiedThresholdOre(sh.share_promille, year)
    doc.text(sh.name, MARGIN, y, { width: 195 })
    doc.text(`${formatPromilleAsPercent(sh.share_promille)} %`, MARGIN + 200, y, {
      width: 60,
      align: 'right',
    })
    doc.text(formatOreToKr(thresholdOre), MARGIN + 280, y, {
      width: CONTENT_WIDTH - 280 + MARGIN,
      align: 'right',
    })
    y += 16
  }

  y += 10
  doc
    .font(FONT_OBLIQUE)
    .fontSize(8)
    .fillColor('#666')
    .text(
      'Gränsbelopp = utrymme för utdelning beskattad som kapitalinkomst (20%). Belopp över gränsbeloppet beskattas som tjänsteinkomst.',
      MARGIN,
      y,
      { width: CONTENT_WIDTH },
    )
  doc.fillColor('#000')

  return y + 30
}

function renderFooter(doc: PDFKit.PDFDocument, _year: number): void {
  const pageHeight = 841.89
  const footerY = pageHeight - 60
  const dateStr = todayLocalFromNow()
  doc
    .font(FONT_OBLIQUE)
    .fontSize(7)
    .fillColor('#999')
    .text(
      `Genererat ${dateStr} av Fritt Bokföring · UTKAST — ej officiell SKV-blankett`,
      MARGIN,
      footerY,
      { width: CONTENT_WIDTH, align: 'center' },
    )
}
