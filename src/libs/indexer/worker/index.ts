// A store run in a worker: the page holds `createWorkerStore`, the worker `serveStore` over the store it makes.

export { createWorkerStore, type ServedStore, serveStore, type StoreHost, type StorePort } from '../storeWorker';
