import { API_BASE } from "./config.js";
import { io } from "socket.io-client";

export const socket = io(API_BASE, {
  withCredentials: true,
  autoConnect: true,
});