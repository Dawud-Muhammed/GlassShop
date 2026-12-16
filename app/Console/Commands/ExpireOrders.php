<?php

namespace App\Console\Commands;

use App\Models\Order;
use App\Shop\OrderWorkflow;
use Illuminate\Console\Command;

class ExpireOrders extends Command
{
    protected $signature = 'orders:expire';

    protected $description = 'Release unpaid reservations after the branch payment window';

    public function handle(): void
    {
        Order::where('status', 'accepted')->where('paid', 0)->where('cancel_pending', false)
            ->where('expires_at', '<', now())->select('id')->lazyById()->each(fn ($o) => OrderWorkflow::expire($o->id));
    }
}
