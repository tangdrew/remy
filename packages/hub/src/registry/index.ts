/**
 * Registry modules - worker and client management
 */

export {
  registerWorker,
  updateHeartbeat,
  getOnlineWorkers,
  getWorkerByTool,
  checkWorkerTimeouts,
} from './workers.js'

export {
  registerClient,
  validateClient,
  getClient,
  listClients,
  deleteClient,
  type Client,
  type ClientRegistration,
} from './clients.js'
