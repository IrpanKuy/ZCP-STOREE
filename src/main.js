import { createApp } from 'vue';
import './assets/style.css';
import App from './App.vue';
import TablePagination from './components/TablePagination.vue';
import FilePreviewModal from './components/FilePreviewModal.vue';
import BuyerChatModal from './components/BuyerChatModal.vue';
import PesananNotepadModal from './components/PesananNotepadModal.vue';
import ShopeeResiModal from './components/ShopeeResiModal.vue';

const app = createApp(App);
app.component('table-pagination', TablePagination);
app.component('file-preview-modal', FilePreviewModal);
app.component('buyer-chat-modal', BuyerChatModal);
app.component('pesanan-notepad-modal', PesananNotepadModal);
app.component('shopee-resi-modal', ShopeeResiModal);
app.mount('#app');
