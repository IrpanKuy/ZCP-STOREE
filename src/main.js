import { createApp } from 'vue';
import './assets/style.css';
import App from './App.vue';
import TablePagination from './components/TablePagination.vue';
import FilePreviewModal from './components/FilePreviewModal.vue';
import BuyerChatModal from './components/BuyerChatModal.vue';

const app = createApp(App);
app.component('table-pagination', TablePagination);
app.component('file-preview-modal', FilePreviewModal);
app.component('buyer-chat-modal', BuyerChatModal);
app.mount('#app');
