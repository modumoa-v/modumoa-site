import { INTEGRATIONS } from './site';

const env = import.meta.env;

/**
 * 광고 지면. 게시자 ID(PUBLIC_ADSENSE_CLIENT)와 지면별 슬롯 ID 가 모두 있어야 출력된다.
 * 값이 없으면 광고 관련 태그가 한 줄도 나가지 않는다.
 *
 * - infeed  : 목록 중간 (카드 12개 뒤)
 * - article : 본문 중간 (정답·요약을 읽고 난 지점)
 * - bottom  : 본문 끝
 * - side    : PC 사이드바 (사이드바가 뜨는 넓은 화면에서만 보이는 세로형 1개)
 */
export type AdPlacement = 'infeed' | 'article' | 'bottom' | 'side';

export const ADS = {
  client: INTEGRATIONS.adsenseClient,
  slots: {
    infeed: (env.PUBLIC_ADSENSE_SLOT_INFEED as string | undefined) || '',
    article: (env.PUBLIC_ADSENSE_SLOT_ARTICLE as string | undefined) || '',
    bottom: (env.PUBLIC_ADSENSE_SLOT_BOTTOM as string | undefined) || '',
    side: (env.PUBLIC_ADSENSE_SLOT_SIDE as string | undefined) || '',
  } satisfies Record<AdPlacement, string>,
  /** PUBLIC_AD_PREVIEW=1 이면 광고 대신 자리 표시 상자를 그린다 (배치 확인용) */
  preview: env.PUBLIC_AD_PREVIEW === '1',
};

export const adsEnabled = Boolean(ADS.client);

/** 사이드바 광고를 그릴지 (슬롯이 있거나 자리 표시 모드일 때) */
export const sideAdEnabled = Boolean(ADS.client && ADS.slots.side) || ADS.preview;
