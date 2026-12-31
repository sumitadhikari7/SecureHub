import { useEffect } from "react";
import { socket } from "./socket";

export default function useAuctionRooms(auctionIds) {
  const roomIds = auctionIds.join(",");

  useEffect(() => {
    if (!roomIds) return;

    const ids = roomIds.split(",");
    const join = () => ids.forEach((id) => socket.emit("joinAuction", id));

    if (socket.connected) join();
    socket.on("connect", join);

    return () => {
      socket.off("connect", join);
      if (socket.connected) ids.forEach((id) => socket.emit("leaveAuction", id));
    };
  }, [roomIds]);
}
