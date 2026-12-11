/**
 * Importing this module registers every background job processor with the queue. Both the API
 * (inline driver) and the worker process (BullMQ driver) import it, so jobs run identically.
 */
import '../modules/documents/documents.processor.js';
import '../modules/notifications/notifications.service.js';
import '../modules/ai-quizzes/quizzes.service.js';
