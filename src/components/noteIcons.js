import { ArrowsClockwise, ClipboardText, ListChecks, ChatCircleText, ChatsCircle, CheckCircle, Clock, ClockCountdown, Cpu, Flag, Package, PencilSimpleLine, SealCheck, SealWarning, UserCircle, UserPlus, Warning, XCircle } from '@phosphor-icons/react';

export const NOTE_ICONS = {
  order_new: Package, order_assigned: UserPlus, spec_request: ClipboardText, spec_confirmed: ListChecks, mismatch: Warning, verify_request: SealCheck, verify_approved: CheckCircle, verify_rejected: XCircle, verify_modify: PencilSimpleLine, verify_message: ChatsCircle,
  stock_low: Cpu, stock_short: SealWarning, delay: ClockCountdown, deadline: Clock, order_status: ArrowsClockwise, order_done: Flag, feedback: ChatCircleText, account: UserCircle,
};
