<?php

namespace App\Policies;

use App\Models\Order;
use App\Models\User;
use App\Shop\Access;

class OrderPolicy
{
    public function view(User $user, Order $order): bool
    {
        if ($user->role === 'customer') {
            return $order->user_id === $user->id;
        }

        return Access::active($user) === $order->branch_id && Access::allows($user, 'orders.view', $order->branch_id);
    }

    public function document(User $user, Order $order, string $module, string $permission = 'download'): bool
    {
        if (! $this->view($user, $order)) {
            return false;
        }
        if ($user->role === 'customer') {
            return $module !== 'refunds' || $permission === 'view';
        }

        return Access::allows($user, $module.'.view', $order->branch_id)
            && Access::allows($user, $module.'.'.$permission, $order->branch_id);
    }
}
