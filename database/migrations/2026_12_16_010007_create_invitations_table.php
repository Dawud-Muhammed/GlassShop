<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('invitations', function (Blueprint $table): void {
            $table->id()->primary('invitations_pkey');
            $table->string('name', 100);
            $table->string('email');
            $table->string('phone', 32);
            $table->foreignId('inviter_id');
            $table->foreignId('branch_id');
            $table->jsonb('grants');
            $table->string('digest', 64);
            $table->timestamp('expires_at');
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamps();

            $table->foreign('inviter_id', 'invitations_inviter_id_foreign')->references('id')->on('users');
            $table->foreign('branch_id', 'invitations_branch_id_foreign')->references('id')->on('branches');
            $table->index('email', 'invitations_email_index');
            $table->unique('digest', 'invitations_digest_unique');
        });

        DB::statement('CREATE UNIQUE INDEX pending_invitation ON invitations (email) WHERE accepted_at IS NULL AND cancelled_at IS NULL');
    }

    public function down(): void
    {
        Schema::dropIfExists('invitations');
    }
};
