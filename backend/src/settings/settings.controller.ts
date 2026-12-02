import { Body, Controller, Get, Patch } from '@nestjs/common';
import { SettingsService, UpdateAppSettingsInput } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  getSettings() {
    return this.settingsService.getMaskedSettings();
  }

  @Patch()
  updateSettings(@Body() input: UpdateAppSettingsInput) {
    return this.settingsService.updateSettings(input);
  }
}
