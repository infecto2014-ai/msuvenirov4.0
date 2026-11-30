import { expect, test } from 'vitest';
import { homeReviews } from './home';
import { reviews } from './reviews';

test('главная показывает первые шесть отзывов мастерской', () => {
  expect(homeReviews).toHaveLength(6);
  expect(homeReviews).toEqual(reviews.slice(0, 6));
});
