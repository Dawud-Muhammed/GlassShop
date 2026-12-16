<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('frame_media', function (Blueprint $table): void {
            $table->id()->primary('frame_media_pkey');
            $table->foreignId('frame_id');
            $table->uuid('asset');
            $table->string('kind', 255);
            $table->string('mime');
            $table->string('alt');
            $table->string('view', 255);
            $table->boolean('cover')->default(false);
            $table->smallInteger('position');

            $table->foreign('frame_id', 'frame_media_frame_id_foreign')
                ->references('id')->on('frames')->restrictOnDelete();
            $table->unique('asset', 'frame_media_asset_unique');
            $table->index(['frame_id', 'position'], 'frame_media_frame_id_position_index');
        });

        DB::statement(<<<'SQL'
            ALTER TABLE frame_media ADD CONSTRAINT frame_media_kind_check
            CHECK (kind IN ('photo', 'video', 'model'))
            SQL);
        DB::statement(<<<'SQL'
            ALTER TABLE frame_media ADD CONSTRAINT frame_media_view_check
            CHECK ("view" IN ('front', 'side', 'rear', 'detail'))
            SQL);
        DB::statement('CREATE UNIQUE INDEX one_primary_photo ON frame_media (frame_id) WHERE cover');
    }

    public function down(): void
    {
        Schema::dropIfExists('frame_media');
    }
};
