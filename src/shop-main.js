import { createApp } from 'vue';
import './assets/shop.css';
import ShopApp from './shop/ShopApp.vue';

const app = createApp(ShopApp);
app.mount('#shop-app');
