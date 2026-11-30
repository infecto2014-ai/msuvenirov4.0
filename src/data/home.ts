import { reviews } from './reviews';
import type { Review } from './types';

/** the first six reviews of reviews.ts — that order already mixes Авито, Яндекс Карты and 2ГИС */
export const homeReviews: Review[] = reviews.slice(0, 6);
