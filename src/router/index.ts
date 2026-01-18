import { createRouter, createWebHistory } from 'vue-router'
import ConsolePage from '../pages/Console.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'console',
      component: ConsolePage,
    },
  ],
})
