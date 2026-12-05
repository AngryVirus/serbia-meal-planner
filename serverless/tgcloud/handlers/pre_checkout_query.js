import { api } from 'sdk';
import { answerCheckout } from '../lib/broadcast.js';
export default async function (query) {
  return answerCheckout({ api, query });
}
