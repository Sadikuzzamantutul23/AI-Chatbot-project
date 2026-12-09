import useSendMessage from "./useSendMessage";
import useEditMessage from "./useEditMessage";
import useRetryMessage from "./useRetryMessage";

export default function useMessageStreamActions(options) {
  const handleSend = useSendMessage(options);
  const handleEditMessage = useEditMessage(options);
  const retryMessage = useRetryMessage(options);

  return { handleSend, handleEditMessage, retryMessage };
}
