/** 폰에서 가이드 글 앞에 붙는 그림 (src/assets/prize/*.svg 의 이름). 새 글은 여기에 없으면 책 그림이 나온다 */
const PICS: Record<string, string> = {
  'no-login-event-guide': 'ticket',
  'event-privacy': 'phone',
  'form-entry-check': 'stationery',
  'prize-tax': 'cash',
  'prize-scam-check': 'consult',
  'winner-check': 'giftset',
  'gifticon-expiry': 'coupon',
  'childbirth-support': 'baby',
  'unclaimed-refund-check': 'wallet2',
  'parking-account-choice': 'pay',
  'deposit-interest-tax': 'gold',
  'hometown-donation': 'donation',
  'unwanted-gift-exchange': 'luckybox',
  'pension-irp-tax-credit': 'bank',
  'winter-car-inspection': 'car',
  'year-end-expiring-points': 'point',
  'year-end-tax-checklist': 'tax',
  '2027-changes': 'calendar',
  'credit-debit-card-ratio': 'pay',
  'subsidy24-bokjiro': 'cash',
};
export const guidePic = (id: string): string => PICS[id] ?? 'book';
